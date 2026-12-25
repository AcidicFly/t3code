import { selectableProviderOptionChoices } from "@t3tools/client-runtime/model-traits";
import type { ProviderOptionDescriptor } from "@t3tools/contracts/model";
import type { ServerProviderUsageWindow } from "@t3tools/contracts/providerUsageLimits";
import { remainingPercent } from "@t3tools/shared/usageLimits";
import { limitsNotice } from "@t3tools/shared/usageLimitsCopy";

import type { ModelEsque } from "./providerIconUtils";
import { nextPoolReset, type ThreadDetailsLimits } from "./ThreadDetailsUsage.logic";

/** A fact about a model, worth a glance while choosing one. */
export type PaneModelChip =
  | { readonly kind: "new" }
  | { readonly kind: "fast" }
  /** A boolean the model offers, such as Ultracode, named by its descriptor. */
  | { readonly kind: "option"; readonly id: string; readonly label: string }
  /** The largest context window the model offers, such as "1M". */
  | { readonly kind: "context"; readonly size: string }
  | { readonly kind: "backend"; readonly name: string }
  | { readonly kind: "legacy" };

/** Boolean options worth naming: modes that change how the model works, not settings of a turn. */
const NAMED_OPTION_IDS = new Set(["ultracode"]);

/**
 * What the model offers beyond its reasoning levels, from its option descriptors, and how its
 * provider lists it. Nothing here is inferred: a model without such data gets no chips.
 */
export function paneModelChips(input: {
  readonly descriptors: ReadonlyArray<ProviderOptionDescriptor>;
  readonly option: ModelEsque | undefined;
}): ReadonlyArray<PaneModelChip> {
  const chips: PaneModelChip[] = [];
  if (input.option?.badge === "new") chips.push({ kind: "new" });
  const fast = input.descriptors.some((descriptor) =>
    descriptor.type === "boolean"
      ? descriptor.id === "fastMode"
      : descriptor.id === "serviceTier" && selectableProviderOptionChoices(descriptor).length > 1,
  );
  if (fast) chips.push({ kind: "fast" });
  for (const descriptor of input.descriptors) {
    if (descriptor.type === "boolean" && NAMED_OPTION_IDS.has(descriptor.id)) {
      chips.push({ kind: "option", id: descriptor.id, label: descriptor.label });
    }
  }
  const contextWindow = input.descriptors.find(
    (descriptor) => descriptor.type === "select" && descriptor.id === "contextWindow",
  );
  const largest =
    contextWindow?.type === "select"
      ? selectableProviderOptionChoices(contextWindow).at(-1)?.label
      : undefined;
  if (largest) chips.push({ kind: "context", size: largest });
  if (input.option?.subProvider) chips.push({ kind: "backend", name: input.option.subProvider });
  if (input.option?.isLegacy) chips.push({ kind: "legacy" });
  return chips;
}

export type PaneUsageRow = {
  readonly id: string;
  readonly label: string;
  /** Percent of the window left, 0 to 100. */
  readonly remaining: number;
  /** The window whose reset comes next, for its countdown. */
  readonly resetWindow: ServerProviderUsageWindow | null;
};

/** The pane fits two under a model's options; the Usage page lists every window. */
const MAX_PANE_USAGE_ROWS = 2;

/** The windows closest to running out, kept in the provider's order. */
function tightest(rows: ReadonlyArray<PaneUsageRow>): ReadonlyArray<PaneUsageRow> {
  if (rows.length <= MAX_PANE_USAGE_ROWS) return rows;
  const kept = new Set(
    rows.toSorted((a, b) => a.remaining - b.remaining).slice(0, MAX_PANE_USAGE_ROWS),
  );
  return rows.filter((row) => kept.has(row));
}

/**
 * The limit windows a pick of `slug` would spend, as the thread details card reads them. Limits
 * that cannot be read show nothing here: the pane has no room to explain why.
 */
export function paneUsageRows(
  limits: ThreadDetailsLimits | null,
  slug: string,
  now: number,
): ReadonlyArray<PaneUsageRow> {
  if (limits === null) return [];
  if (limits.kind === "pool") {
    return tightest(
      limits.windows.map((window) => ({
        id: window.id,
        label: window.label,
        remaining: Math.max(0, Math.min(100, window.remainingPercent)),
        resetWindow: nextPoolReset(window, now)?.member.window ?? null,
      })),
    );
  }
  if (limits.limits.needsUsageAccess || limitsNotice(limits.limits) !== null) return [];
  return tightest(
    limits.limits.windows
      .filter((window) => window.modelIds === undefined || window.modelIds.includes(slug))
      .map((window) => ({
        id: window.id,
        label: window.label,
        remaining: remainingPercent(window),
        resetWindow: window,
      })),
  );
}

/** Low quota takes the warning colors, as the thread details card's bars do. */
export function paneUsageTone(remaining: number): "error" | "warning" | null {
  if (remaining <= 10) return "error";
  if (remaining <= 20) return "warning";
  return null;
}
