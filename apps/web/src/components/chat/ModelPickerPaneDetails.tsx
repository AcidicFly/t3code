import { useAtomValue } from "@effect/atom-react";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ProviderOptionDescriptor } from "@t3tools/contracts/model";
import type { ProviderDriverKind, ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import type { UsageLimitSourceSnapshots } from "@t3tools/contracts/providerUsageLimits";
import { formatResetsIn } from "@t3tools/shared/usageLimitsCopy";
import * as Atom from "effect/reactivity/Atom";
import { useGT, useMessages } from "gt-react";
import { WorkflowIcon } from "lucide-react";
import { type CSSProperties, memo, use } from "react";

import { useNowMinute } from "../../hooks/useNowMinute";
import { cn } from "~/lib/utils";
import { serverEnvironment } from "../../state/server";
import { FastBolt } from "./EffortGlyph";
import {
  type PaneModelChip,
  paneModelChips,
  type PaneUsageRow,
  paneUsageRows,
  paneUsageTone,
} from "./ModelPickerPaneDetails.logic";
import { providerLogoColor } from "./ProviderInstanceIcon";
import { DockedPickerContext, type DockedPickerModel } from "./ProviderModelPicker";
import { resolveThreadDetailsLimits } from "./ThreadDetailsUsage.logic";

const EMPTY_USAGE_LIMIT_SOURCES: UsageLimitSourceSnapshots = [];
const EMPTY_USAGE_LIMIT_SOURCES_ATOM = Atom.make<UsageLimitSourceSnapshots>(
  EMPTY_USAGE_LIMIT_SOURCES,
).pipe(Atom.withLabel("model-picker-pane-usage-limit-sources:empty"));

const environmentUsageLimitSourcesAtom = Atom.family((environmentId: EnvironmentId) =>
  Atom.make(
    (get) =>
      get(serverEnvironment.configValueAtom(environmentId))?.usageLimitSources ??
      EMPTY_USAGE_LIMIT_SOURCES,
  ).pipe(Atom.withLabel(`model-picker-pane-usage-limit-sources:${environmentId}`)),
);

const usageLimitSourcesAtom = (environmentId: EnvironmentId | null) =>
  environmentId === null
    ? EMPTY_USAGE_LIMIT_SOURCES_ATOM
    : environmentUsageLimitSourcesAtom(environmentId);

function PaneChip(props: { chip: PaneModelChip }) {
  const gt = useGT();
  const { chip } = props;
  return (
    <li
      className={cn(
        "flex h-5 max-w-full items-center gap-1 rounded-full px-2 text-2xs",
        chip.kind === "new"
          ? "bg-update/15 font-medium text-update-foreground"
          : "bg-foreground/[0.06] text-muted-foreground",
      )}
    >
      {chip.kind === "new" ? (
        gt({ context: "badge on a newly added model" })`New`
      ) : chip.kind === "fast" ? (
        <>
          <FastBolt ultra={false} />
          {gt({ context: "response speed" })`Fast`}
        </>
      ) : chip.kind === "option" ? (
        <>
          {chip.id === "ultracode" ? (
            <WorkflowIcon aria-hidden="true" className="size-3 shrink-0" />
          ) : null}
          <span className="truncate">{chip.label}</span>
        </>
      ) : chip.kind === "context" ? (
        gt({ context: "largest context window a model offers, such as 1M" })`${{
          size: chip.size,
        }} context`
      ) : chip.kind === "backend" ? (
        <span className="truncate">{chip.name}</span>
      ) : (
        gt({ context: "chip on a model its provider has since replaced" })`Older model`
      )}
    </li>
  );
}

function PaneUsageMeter(props: { row: PaneUsageRow; now: number }) {
  const gt = useGT();
  const m = useMessages();
  const { row } = props;
  const left = row.remaining;
  const tone = paneUsageTone(left);
  const reset = row.resetWindow ? formatResetsIn(row.resetWindow, props.now, m, "refill") : null;
  return (
    <div className="flex flex-col gap-0.5">
      <div className="flex min-w-0 items-baseline gap-2 text-xs">
        <span className="min-w-0 truncate text-foreground/80">{row.label}</span>
        {reset ? (
          <span className="ms-auto shrink-0 text-2xs text-muted-foreground tabular-nums">
            {reset}
          </span>
        ) : null}
      </div>
      <div className="flex items-center gap-2">
        <div
          role="meter"
          aria-label={gt`${{ label: row.label }}: ${{ left }}% left`}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={left}
          className="h-1 min-w-0 flex-1 overflow-hidden rounded-full bg-foreground/[0.08]"
        >
          {left > 0 ? (
            <div
              className={cn(
                "h-full rounded-full",
                tone === "error"
                  ? "bg-error"
                  : tone === "warning"
                    ? "bg-warning"
                    : "bg-(--pane-meter)",
              )}
              style={{ width: `max(${left}%, 0.25rem)` }}
            />
          ) : null}
        </div>
        <span
          aria-hidden="true"
          className={cn(
            "w-8 shrink-0 text-end font-medium text-2xs tabular-nums",
            tone === "error"
              ? "text-error-foreground"
              : tone === "warning"
                ? "text-warning-foreground"
                : "text-muted-foreground",
          )}
        >
          {left}%
        </span>
      </div>
    </div>
  );
}

/** The limits a pick of this model would spend, in its provider's color. */
const PaneUsage = memo(function PaneUsage(props: {
  instanceId: ProviderInstanceId;
  slug: string;
  driverKind: ProviderDriverKind;
}) {
  const gt = useGT();
  const { environmentId, providers } = use(DockedPickerContext);
  const usageLimitSources = useAtomValue(usageLimitSourcesAtom(environmentId));
  const nowMinute = useNowMinute();
  const now = Date.parse(`${nowMinute}:00Z`);
  const rows = paneUsageRows(
    resolveThreadDetailsLimits(props.instanceId, props.slug, providers, usageLimitSources, now),
    props.slug,
    now,
  );
  if (rows.length === 0) return null;
  const accent = providerLogoColor(props.driverKind);
  return (
    <section
      aria-label={gt`Usage limits`}
      className="flex flex-col gap-2.5 rounded-lg bg-foreground/[0.04] p-2 inset-ring inset-ring-foreground/[0.06]"
      style={
        {
          // The provider's color, as the slider above uses; monochrome logos get the theme's ink.
          "--pane-meter": accent ?? "color-mix(in oklab, var(--foreground) 72%, transparent)",
        } as CSSProperties
      }
    >
      {rows.map((row) => (
        <PaneUsageMeter key={row.id} row={row} now={now} />
      ))}
    </section>
  );
});

/**
 * Fills the effort pane under its controls: what the shown model offers sits beneath them, and how
 * much of its provider's limits is left sits at the bottom, where it holds still between models.
 * Each fades in when what it describes changes, while the slider above stays put.
 */
export const ModelPaneDetails = memo(function ModelPaneDetails(props: {
  model: DockedPickerModel;
  /** Set while the details are of a model other than the one the controls above belong to. */
  previewing: boolean;
  descriptors: ReadonlyArray<ProviderOptionDescriptor>;
}) {
  const chips = paneModelChips({ descriptors: props.descriptors, option: props.model.option });
  return (
    <>
      {props.previewing ? (
        <p
          key={`name:${props.model.key}`}
          dir="auto"
          className="mt-2 truncate border-t border-border/70 px-1 pt-2 text-foreground/80 text-xs motion-safe:animate-step-in"
        >
          {props.model.label}
        </p>
      ) : null}
      {chips.length > 0 ? (
        <ul
          key={props.model.key}
          className="flex flex-wrap gap-1 px-1 pt-2.5 motion-safe:animate-step-in"
        >
          {chips.map((chip) => (
            <PaneChip key={chip.kind === "option" ? `option:${chip.id}` : chip.kind} chip={chip} />
          ))}
        </ul>
      ) : null}
      {/* Models of one provider share its limits, so the card stays put between them. */}
      <div key={props.model.instanceId} className="mt-auto px-1 pt-2.5 motion-safe:animate-step-in">
        <PaneUsage
          instanceId={props.model.instanceId}
          slug={props.model.slug}
          driverKind={props.model.entry.driverKind}
        />
      </div>
    </>
  );
});
