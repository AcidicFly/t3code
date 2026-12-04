import { useGT } from "gt-react";
import { RotateCcwIcon } from "lucide-react";
import { type CSSProperties, memo, type PointerEvent, useEffect, useRef, useState } from "react";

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

/*
 * Damped springs sampled for CSS linear(), so the motion stays on the compositor with no JS loop.
 * The knob overshoots its level by about 6%, the fill settles softer and starts later so its edge
 * trails the knob, and the knob's squish wobbles.
 */
const KNOB_SPRING = [
  0, 0.035, 0.124, 0.243, 0.375, 0.507, 0.631, 0.741, 0.834, 0.909, 0.966, 1.008, 1.036, 1.053,
  1.062, 1.063, 1.06, 1.054, 1.046, 1.038, 1.029, 1.022, 1.015, 1.009, 1.005, 1.001, 0.999, 0.997,
  0.996, 0.996, 0.996, 0.996, 0.997, 0.997, 0.998, 0.998, 1,
];
const FILL_SPRING = [
  0, 0.037, 0.124, 0.238, 0.36, 0.478, 0.587, 0.682, 0.762, 0.828, 0.881, 0.921, 0.951, 0.973,
  0.989, 0.999, 1.006, 1.009, 1.011, 1.011, 1.01, 1.009, 1.008, 1.007, 1.005, 1.004, 1.003, 1.002,
  1,
];
const SQUISH_SPRING = [
  0, 0.066, 0.228, 0.436, 0.65, 0.84, 0.992, 1.097, 1.157, 1.179, 1.171, 1.145, 1.109, 1.07, 1.035,
  1.006, 0.986, 0.973, 0.968, 0.969, 0.973, 0.979, 0.986, 0.993, 0.998, 1.002, 1.004, 1.006, 1.006,
  1.005, 1.004, 1.003, 1.002, 1.001, 1, 0.999, 1,
];
const KNOB_SPRING_EASE = `linear(${KNOB_SPRING.join(", ")})`;
const FILL_SPRING_EASE = `linear(${FILL_SPRING.join(", ")})`;
const SQUISH_SPRING_EASE = `linear(${SQUISH_SPRING.join(", ")})`;
const KNOB_SPRING_STYLE: CSSProperties = { transitionTimingFunction: KNOB_SPRING_EASE };
const SQUISH_SPRING_STYLE: CSSProperties = { transitionTimingFunction: SQUISH_SPRING_EASE };
const FILL_TRACK_STYLE: CSSProperties = {
  translate: "calc((100cqw - var(--effort-knob)) * (var(--effort-t) - 1)) 0",
  // Brightest under the knob, thinning toward the start like a trail.
  backgroundImage:
    "linear-gradient(to right, color-mix(in oklab, var(--effort-accent) 58%, transparent), var(--effort-accent) calc(100% - var(--effort-knob)))",
  transitionTimingFunction: FILL_SPRING_EASE,
};
const KNOB_TRANSLATE_STYLE: CSSProperties = {
  translate: "calc((100cqw - var(--effort-knob)) * var(--effort-t)) 0",
  ...KNOB_SPRING_STYLE,
};
/** Matches the fill's duration-600 and delay-30 classes. */
const FILL_MS = 600;
const FILL_LAG_MS = 30;
/** The fill's visible end is the knob's far edge, about 9% of the run past the level itself. */
const FILL_EDGE_LEAD = 0.09;

const validCssColors = new Map<string, boolean>();
function isValidCssColor(color: string): boolean {
  const cached = validCssColors.get(color);
  if (cached !== undefined) return cached;
  const supported = CSS.supports("color", color);
  validCssColors.set(color, supported);
  return supported;
}

/** Where stop `index` of `count` sits along the track, as a 0–1 share of its run. */
function share(index: number, count: number) {
  return count > 1 ? index / (count - 1) : 0;
}

/** When the fill's moving edge crosses dot `index` on a move from `from` to `to`, in ms. */
function sweptAt(index: number, from: number, to: number, count: number) {
  const start = share(from, count);
  const progress = (share(index, count) - FILL_EDGE_LEAD - start) / (share(to, count) - start);
  const sample = FILL_SPRING.findIndex((at) => at >= Math.min(1, progress));
  return Math.round(FILL_LAG_MS + (Math.max(0, sample) / (FILL_SPRING.length - 1)) * FILL_MS);
}

// Isolates the render-time direction update so label direction changes skip a second pass on EffortSlider.
const EffortSliderLabel = memo(function EffortSliderLabel(props: {
  shown: number | null;
  shownLabel: string;
  previewing: boolean;
}) {
  const [labelMove, setLabelMove] = useState({ at: props.shown, rising: true });
  if (labelMove.at !== props.shown) {
    setLabelMove({
      at: props.shown,
      rising: props.shown === null || labelMove.at === null || props.shown > labelMove.at,
    });
  }
  return (
    <span
      // A new name enters from blur instead of swapping in place.
      key={props.shownLabel}
      aria-hidden="true"
      className={cn(
        "col-start-2 truncate text-center font-medium text-sm transition-[opacity,translate,filter] duration-200 ease-out starting:opacity-0 starting:blur-xs motion-reduce:transition-none",
        labelMove.rising ? "starting:translate-y-2" : "starting:-translate-y-2",
        props.previewing ? "text-muted-foreground" : "text-(--effort-label)",
      )}
    >
      {props.shownLabel}
    </span>
  );
});

/**
 * A reasoning effort's levels as a slider: the accent fills up to a knob that rests on the chosen
 * level, and each level is a dot. Every dot is a radio, so focus, typed letters, and Up and Down
 * work as they do on the column's other rows; Left and Right step the level like a slider.
 */
export const EffortSlider = memo(function EffortSlider(props: {
  label: string;
  stops: ReadonlyArray<EffortSliderStop>;
  value: string | null;
  /** Names a value the levels do not include, such as an Ultrathink prompt's. */
  valueLabel?: string | undefined;
  /** The provider's brand color; monochrome logos get the theme's ink. */
  accent: string | null;
  disabled?: boolean | undefined;
  onPick: (id: string) => void;
}) {
  const gt = useGT();
  const trackRef = useRef<HTMLDivElement>(null);
  // Cached within a single frame so high-rate pointer moves avoid repeated layout reads while
  // staying fresh across popup repositioning, entrance scale animations, and resizes.
  const trackRectRef = useRef<{ left: number; width: number; height: number } | null>(null);
  const rectFrameRef = useRef<number | null>(null);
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
  const shownLabel = shownStop?.label ?? props.valueLabel ?? props.label;
  const defaultStop = stops.find((stop) => stop.isDefault) ?? null;
  const defaultWord = gt({ context: "marks the default option" })`Default`;
  // The registered --effort-accent drops a value that is not a color, which would hide the fill.
  const accent = props.accent && isValidCssColor(props.accent) ? props.accent : null;

  // Where the fill last moved from, so each dot it sweeps pops as the fill's edge reaches it.
  const [travel, setTravel] = useState({ from: resting, to: resting, turn: 0 });
  if (travel.to !== resting) setTravel({ from: travel.to, to: resting, turn: travel.turn + 1 });

  const clearTrackRect = () => {
    trackRectRef.current = null;
    if (rectFrameRef.current !== null) {
      window.cancelAnimationFrame(rectFrameRef.current);
      rectFrameRef.current = null;
    }
  };
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- cancels any pending animation-frame rect cache invalidation on unmount
  useEffect(() => {
    return () => {
      if (rectFrameRef.current !== null) {
        window.cancelAnimationFrame(rectFrameRef.current);
        rectFrameRef.current = null;
      }
    };
  }, []);
  const measureTrack = (cache = true) => {
    const track = trackRef.current;
    if (!track) return null;
    const rect = track.getBoundingClientRect();
    const measured = { left: rect.left, width: rect.width, height: rect.height };
    if (cache) {
      trackRectRef.current = measured;
      if (rectFrameRef.current === null) {
        rectFrameRef.current = window.requestAnimationFrame(() => {
          rectFrameRef.current = null;
          trackRectRef.current = null;
        });
      }
    }
    return measured;
  };
  const indexAt = (clientX: number, refresh = false, cache = true) => {
    if (count === 0) return 0;
    const rect = (!refresh && trackRectRef.current) || measureTrack(cache);
    if (!rect) return 0;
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
    clearTrackRect();
    setDrag(null);
  };
  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (props.disabled || event.button !== 0 || dragPointer.current !== null) return;
    releasePicked.current = false;
    dragPointer.current = event.pointerId;
    event.currentTarget.setPointerCapture(event.pointerId);
    setDrag(indexAt(event.clientX, true));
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
    const index = indexAt(event.clientX, true, false);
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
          // Monochrome logos fill with the theme's ink: near-white on dark, near-black on light.
          "--effort-accent":
            accent ?? "color-mix(in oklab, var(--foreground) 88%, var(--background))",
          // Dots on the fill: white on brand colors, black once the fill turns pale (light ink, yellow).
          "--effort-dot":
            "oklch(from var(--effort-accent) clamp(0, (0.8 - l) * 100, 1) 0 0 / 0.72)",
          "--effort-label": "color-mix(in oklab, var(--effort-accent) 84%, var(--foreground))",
        } as CSSProperties
      }
    >
      <div className="grid h-5 grid-cols-[1.25rem_1fr_1.25rem] items-center">
        <EffortSliderLabel
          shown={shown}
          shownLabel={shownLabel}
          previewing={preview !== null && preview !== resting}
        />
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
        data-dragging={drag !== null ? "" : undefined}
        className={cn(
          "group/track @container relative h-(--effort-knob) touch-none select-none",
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
        onPointerLeave={() => {
          if (dragPointer.current === null) clearTrackRect();
          setPreview(null);
        }}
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
              "absolute inset-0 rounded-full transition-[translate,opacity] delay-30 duration-600 motion-reduce:transition-none",
              resting === null && "opacity-0",
            )}
            style={FILL_TRACK_STYLE}
          />
        </div>
        {stops.map((stop, index) => {
          const isSelected = stop.id === props.value;
          const filled = resting !== null && index < resting;
          const { from, to } = travel;
          const sweep =
            from !== null &&
            to !== null &&
            index >= Math.min(from, to) &&
            index < Math.max(from, to)
              ? `${sweptAt(index, from, to, count)}ms`
              : undefined;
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
                // Alternating names restart the pop on every sweep; the delay waits for the fill's edge.
                data-effort-pop={sweep ? (travel.turn % 2 === 0 ? "a" : "b") : undefined}
                className={cn(
                  "size-1.25 rounded-full transition-colors duration-150 motion-reduce:transition-none",
                  filled ? "bg-(--effort-dot)" : "bg-foreground/32",
                )}
                style={
                  sweep
                    ? ({ transitionDelay: sweep, "--effort-pop-delay": sweep } as CSSProperties)
                    : undefined
                }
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
            className="pointer-events-none absolute top-0 left-0 z-10 size-(--effort-knob) transition-[translate] duration-560 motion-reduce:transition-none"
            style={KNOB_TRANSLATE_STYLE}
          >
            {props.disabled ? null : (
              <span className="absolute inset-0 scale-75 rounded-full bg-(--effort-accent) opacity-0 blur-sm transition-[opacity,scale] duration-300 ease-out group-hover/track:scale-150 group-hover/track:opacity-45 group-has-focus-visible/track:scale-150 group-has-focus-visible/track:opacity-45 group-data-dragging/track:scale-165 group-data-dragging/track:opacity-60 motion-reduce:transition-none" />
            )}
            <span
              // The hairline keeps the knob's edge on pale fills: yellow, or the ink in dark mode.
              className="absolute inset-0 rounded-full bg-white shadow-md inset-ring inset-ring-black/8 transition-[scale] duration-420 group-data-dragging/track:scale-x-115 group-data-dragging/track:scale-y-90 motion-reduce:transition-none"
              style={SQUISH_SPRING_STYLE}
            />
          </span>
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
});
