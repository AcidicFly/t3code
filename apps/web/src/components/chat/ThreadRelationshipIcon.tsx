import { normalizeProviderAccentColor } from "@t3tools/client-runtime/state/provider-instance-display";
import type { ProviderDriverKind } from "@t3tools/contracts/providerInstance";
import type { ServerProvider } from "@t3tools/contracts/server";
import { mSource, msg } from "gt-react";
import { BotIcon, type LucideIcon } from "lucide-react";
import type { CSSProperties } from "react";
import type { MessageResolver } from "../../i18n/messages";
import { cn } from "../../lib/utils";
import { observeVisibleAnimation } from "../../lib/visibleAnimation";
import {
  hasInstanceBadge,
  shouldShowInstanceBadge,
  type ProviderInstanceEntry,
} from "../../providerInstances";
import { ProviderInstanceIcon, providerLogoColor } from "./ProviderInstanceIcon";

/** A lineage row whose agent is at work right now, and so gets the live treatment. */
export function isLiveLineageStatus(status: string | null | undefined): boolean {
  return status === "running" || status === "in_progress";
}

export function threadRelationshipStatusLabel(
  status: string | null,
  resolve: MessageResolver = mSource,
): string {
  switch (status) {
    case "preparing":
    case "starting":
      return resolve(msg({ context: "agent status" })`Starting`);
    case "running":
    case "in_progress":
      return resolve(msg({ context: "agent status" })`Running`);
    case "pending":
    case "queued":
      return resolve(msg({ context: "agent status" })`Queued`);
    case "waiting":
    case "blocked":
      return resolve(msg({ context: "agent status" })`Waiting`);
    case "completed":
      return resolve(msg({ context: "agent status" })`Done`);
    case "failed":
    case "error":
      return resolve(msg({ context: "agent status" })`Failed`);
    case "cancelled":
    case "interrupted":
      return resolve(msg({ context: "agent status" })`Stopped`);
    case "rolled_back":
      return resolve(msg({ context: "agent status" })`Reverted`);
    case "resolved_native":
      return resolve(msg({ context: "agent status" })`Resolved (native)`);
    case "resolved_portable":
      return resolve(msg({ context: "agent status" })`Resolved (portable)`);
    case "consumed":
      return resolve(msg({ context: "agent status" })`Consumed`);
    case "superseded":
      return resolve(msg({ context: "agent status" })`Superseded`);
    case "idle":
      return resolve(msg({ context: "agent status" })`Idle`);
    default:
      return resolve(msg({ context: "agent status" })`Unknown`);
  }
}

export function ThreadRelationshipIcon({
  driver,
  provider,
  providerEntries = [],
  anyInstanceBadge = hasInstanceBadge(providerEntries),
  status,
  fallbackIcon: FallbackIcon = BotIcon,
  observeVisibility = true,
}: {
  driver?: ProviderDriverKind | undefined;
  provider?: ServerProvider | undefined;
  providerEntries?: ReadonlyArray<ProviderInstanceEntry>;
  /** For rows that can't take `providerEntries` but sit in the same list as rows that do. */
  anyInstanceBadge?: boolean;
  status: string | null;
  fallbackIcon?: LucideIcon;
  /** False when an ancestor row already observes visibility and provides `--visible-animation-state`. */
  observeVisibility?: boolean;
}) {
  const iconClassName = "size-4 shrink-0 text-muted-foreground";
  const entry = driver
    ? providerEntries.find((candidate) => candidate.instanceId === provider?.instanceId)
    : undefined;
  const showInstanceBadge = entry !== undefined && shouldShowInstanceBadge(entry, providerEntries);
  const live = isLiveLineageStatus(status);
  // The ring turns in the instance's own accent, else the logo's colour; logos that swap between
  // black and white per theme fall back to the running blue in CSS.
  const liveAccent =
    normalizeProviderAccentColor(entry?.accentColor) ?? (driver ? providerLogoColor(driver) : null);
  return (
    <span
      ref={live && observeVisibility ? observeVisibleAnimation : undefined}
      className="relative inline-flex h-4 min-w-4 shrink-0 items-center justify-center"
    >
      {live ? (
        // Before the icon, so an instance badge paints over the ring.
        <span
          aria-hidden="true"
          className="lineage-live-ring"
          style={
            liveAccent ? ({ "--lineage-live-accent": liveAccent } as CSSProperties) : undefined
          }
        />
      ) : null}
      {driver ? (
        <ProviderInstanceIcon
          driverKind={driver}
          displayName={entry?.displayName ?? provider?.displayName ?? driver}
          accentColor={entry?.accentColor}
          acpRegistryAgentId={entry?.acpRegistryAgentId}
          acpRegistryIconUrl={entry?.acpRegistryIconUrl ?? provider?.iconUrl}
          showBadge={showInstanceBadge}
          size="compact"
          iconClassName={iconClassName}
          className="z-auto"
        />
      ) : (
        <FallbackIcon className={iconClassName} />
      )}
      {/* The ring says a running agent is at work, so only calm rows keep the status dot. */}
      {live ? null : (
        <span
          className={cn(
            "absolute left-3 size-2 rounded-full border-2 border-card",
            anyInstanceBadge ? "-top-1" : "-bottom-1",
            status === "pending" || status === "waiting"
              ? "bg-info"
              : status === "failed" || status === "error"
                ? "bg-destructive"
                : status === "completed"
                  ? "bg-success"
                  : "bg-muted-foreground/45",
          )}
          aria-hidden="true"
        />
      )}
    </span>
  );
}
