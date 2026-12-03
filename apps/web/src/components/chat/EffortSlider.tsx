import { useGT } from "gt-react";
import { RotateCcwIcon } from "lucide-react";
import { type CSSProperties, type PointerEvent, useRef, useState } from "react";

import { cn } from "~/lib/utils";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";

export type EffortSliderStop = {
  readonly id: string;
  readonly label: string;
  readonly description?: string | undefined;
  readonly isDefault?: boolean | undefined;
};

/** The knob's diameter; the track is a little shorter so the knob stands proud of it. */
const KNOB = "1.75rem";

/** Where stop `index` of `count` sits along the track, as a 0–1 share of its run. */
function share(index: number, count: number) {
  return count > 1 ? index / (count - 1) : 0;
}

/**
 * A reasoning effort's levels as a slider: the accent fills up to a knob that rests on the chosen
 * level, and each level is a dot. Every dot is a radio, so focus, typed letters, and Up and Down
 * work as they do on the column's other rows; Left and Right step the level like a slider.
 */
export function EffortSlider(props: {
  label: string;
  stops: ReadonlyArray<EffortSliderStop>;
  value: string | null;
  /** Names a value the levels do not include, such as an Ultrathink prompt's. */
  valueLabel?: string | undefined;
  /** The provider's brand color; monochrome logos get a neutral fill. */
  accent: string | null;
  disabled?: boolean | undefined;
  onPick: (id: string) => void;
}) {
  const gt = useGT();
  const trackRef = useRef<HTMLDivElement>(null);
  const [dragAt, setDrag] = useState<number | null>(null);
  // The pointer that started a drag; other fingers neither move nor commit it.
  const dragPointer = useRef<number | null>(null);
  // A release picks the level, so the click that may follow it on a dot must not pick again.
  const releasePicked = useRef(false);
  const [previewAt, setPreview] = useState<number | null>(null);
  const { stops } = props;
  const count = stops.length;
  // Another model can offer fewer levels while the pointer still rests on the track.
  const preview = previewAt !== null && previewAt < count ? previewAt : null;
  const drag = dragAt !== null && dragAt < count ? dragAt : null;
  const selected = stops.findIndex((stop) => stop.id === props.value);
  const resting = drag ?? (selected === -1 ? null : selected);
  const shown = preview ?? resting;
  const shownStop = shown === null ? null : stops[shown];
  const defaultStop = stops.find((stop) => stop.isDefault) ?? null;
  const defaultWord = gt({ context: "marks the default option" })`Default`;

  const indexAt = (clientX: number) => {
    const track = trackRef.current;
    if (!track || count === 0) return 0;
    const rect = track.getBoundingClientRect();
    const knob = rect.height;
    const run = Math.max(1, rect.width - knob);
    const at = (clientX - rect.left - knob / 2) / run;
    return Math.min(count - 1, Math.max(0, Math.round(at * (count - 1))));
  };
  const focusStop = (index: number) => {
    const buttons = trackRef.current?.querySelectorAll<HTMLButtonElement>("[data-effort-row]");
    buttons?.[index]?.focus({ preventScroll: true });
  };
  const commit = (index: number) => {
    const stop = stops[index];
    if (stop && stop.id !== props.value) props.onPick(stop.id);
  };

  const endDrag = () => {
    dragPointer.current = null;
    setDrag(null);
  };
  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (props.disabled || event.button !== 0 || dragPointer.current !== null) return;
    releasePicked.current = false;
    dragPointer.current = event.pointerId;
    event.currentTarget.setPointerCapture(event.pointerId);
    setDrag(indexAt(event.clientX));
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (props.disabled) return;
    const dragging = dragPointer.current !== null;
    if (dragging && event.pointerId !== dragPointer.current) return;
    const index = indexAt(event.clientX);
    if (dragging) setDrag(index);
    setPreview(index);
  };
  const onPointerUp = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerId !== dragPointer.current) return;
    const index = indexAt(event.clientX);
    endDrag();
    releasePicked.current = true;
    commit(index);
    focusStop(index);
  };
  const resetToDefault = (stop: EffortSliderStop) => {
    props.onPick(stop.id);
    // The reset button leaves with the change, so focus lands on the level it chose.
    focusStop(stops.indexOf(stop));
  };

  return (
    <div
      data-effort-slider
      className={cn("flex flex-col gap-2 px-1 pt-0.5 pb-1", props.disabled && "opacity-56")}
      style={
        {
          "--effort-knob": KNOB,
          // The focus ring sits just outside the knob, drawn inset on a slightly larger circle.
          "--effort-halo": `calc(${KNOB} + 0.375rem)`,
          "--effort-accent":
            props.accent ?? "color-mix(in oklab, var(--foreground) 46%, transparent)",
        } as CSSProperties
      }
    >
      <div className="grid h-5 grid-cols-[1.25rem_1fr_1.25rem] items-center">
        <span
          aria-hidden="true"
          className={cn(
            "col-start-2 truncate text-center font-medium text-sm transition-colors",
            preview !== null && preview !== resting
              ? "text-muted-foreground"
              : props.accent
                ? "text-(--effort-accent)"
                : "text-foreground",
          )}
        >
          {shownStop?.label ?? props.valueLabel ?? props.label}
        </span>
        {defaultStop && props.value !== defaultStop.id && !props.disabled ? (
          <SharedTooltipTrigger
            render={
              <button
                type="button"
                // Not a tab stop: the column's one stop is the chosen level. Up reaches it.
                tabIndex={-1}
                data-effort-row
                aria-label={gt`Reset to default`}
                className="col-start-3 flex size-5 cursor-pointer items-center justify-center rounded-full text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
                onClick={() => resetToDefault(defaultStop)}
              />
            }
            label={gt`Reset to default`}
          >
            <RotateCcwIcon aria-hidden="true" className="size-3.5" />
          </SharedTooltipTrigger>
        ) : null}
      </div>
      <div
        ref={trackRef}
        role="radiogroup"
        aria-label={props.label}
        className={cn(
          "@container relative h-(--effort-knob) touch-none select-none",
          props.disabled ? "cursor-not-allowed" : "cursor-pointer",
        )}
        style={{ "--effort-t": share(resting ?? 0, count) } as CSSProperties}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={(event) => {
          if (event.pointerId === dragPointer.current) endDrag();
        }}
        onLostPointerCapture={(event) => {
          if (event.pointerId === dragPointer.current) endDrag();
        }}
        onPointerLeave={() => setPreview(null)}
        onKeyDown={() => {
          releasePicked.current = false;
        }}
        onClickCapture={(event) => {
          if (!releasePicked.current) return;
          releasePicked.current = false;
          event.stopPropagation();
        }}
      >
        <div className="absolute inset-x-0 top-1/2 h-[calc(var(--effort-knob)-0.25rem)] -translate-y-1/2 overflow-hidden rounded-full bg-foreground/[0.08] inset-ring inset-ring-foreground/[0.06]">
          {/* A full-width pill slid left, so the fill moves on the compositor and keeps its round end. */}
          <div
            aria-hidden="true"
            className={cn(
              "absolute inset-0 rounded-full bg-(--effort-accent) transition-[translate] duration-200 ease-out motion-reduce:transition-none",
              resting === null && "opacity-0",
            )}
            style={{
              translate: "calc((100cqw - var(--effort-knob)) * (var(--effort-t) - 1)) 0",
            }}
          />
        </div>
        {stops.map((stop, index) => {
          const isSelected = stop.id === props.value;
          const filled = resting !== null && index < resting;
          return (
            <button
              key={stop.id}
              type="button"
              role="radio"
              aria-checked={isSelected}
              aria-label={stop.label}
              aria-description={
                stop.isDefault
                  ? [defaultWord, stop.description].filter(Boolean).join(". ")
                  : stop.description
              }
              disabled={props.disabled}
              data-effort-row
              data-effort-level={stop.label}
              tabIndex={(selected === -1 ? index === 0 : isSelected) ? 0 : -1}
              className="group/stop absolute top-0 flex h-full -translate-x-1/2 items-center justify-center outline-none disabled:cursor-not-allowed"
              style={{
                insetInlineStart: `calc(var(--effort-knob) / 2 + (100cqw - var(--effort-knob)) * ${share(index, count)})`,
                width: `max(var(--effort-knob), calc((100cqw - var(--effort-knob)) / ${Math.max(1, count - 1)}))`,
              }}
              onFocus={() => setPreview(index)}
              onBlur={() => setPreview(null)}
              // Pointer picks commit on release; this is Enter and Space.
              onClick={() => commit(index)}
            >
              <span
                aria-hidden="true"
                className={cn(
                  "size-1.25 rounded-full transition-colors duration-200",
                  filled ? "bg-white/72" : "bg-foreground/32",
                )}
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 left-1/2 z-20 size-(--effort-halo) -translate-1/2 rounded-full ring-ring ring-inset group-focus-visible/stop:ring-2"
              />
            </button>
          );
        })}
        {resting !== null ? (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-0 left-0 z-10 size-(--effort-knob) rounded-full bg-white shadow-md transition-[translate] duration-200 ease-out motion-reduce:transition-none"
            style={{ translate: "calc((100cqw - var(--effort-knob)) * var(--effort-t)) 0" }}
          />
        ) : null}
      </div>
      <p className="line-clamp-3 min-h-8 px-0.5 text-muted-foreground text-xs leading-4">
        {shownStop?.isDefault ? (
          <span className="me-1.5 font-medium text-foreground/80">{defaultWord}</span>
        ) : null}
        {shownStop?.description}
      </p>
    </div>
  );
}
