import { useAtomValue } from "@effect/atom-react";
import { refreshUsageLimits } from "@t3tools/client-runtime/state/usage";
import {
  collectLimitAccounts,
  collectLimitPools,
  displayLimitWindows,
  type LimitPool,
  type LimitPoolWindow,
} from "@t3tools/shared/usageLimits";
import {
  cursorUsageWindowDetails,
  formatDuration,
  formatResetsIn,
} from "@t3tools/shared/usageLimitsCopy";
import { useNavigate } from "@tanstack/react-router";
import { T, useGT, useMessages } from "gt-react";
import { ChevronRightIcon } from "lucide-react";
import { memo, type ReactNode, useId, useState } from "react";

import { cn } from "~/lib/utils";
import { environmentPresentations } from "../../state/presentation";
import { serverEnvironment } from "../../state/server";
import { useAtomCommand } from "../../state/use-atom-command";
import { ProviderInstanceIcon } from "../chat/ProviderInstanceIcon";
import { providerClients } from "../settings/providerDriverMeta";
import { Popover, PopoverPopup, PopoverTrigger } from "../ui/popover";
import { SidebarMenuButton, SidebarMenuItem, useSidebarMobile } from "../ui/sidebar";
import { remainingTone, windowForecast } from "./sidebarUsageRings.logic";

const RING_SIZE = 28;
const RING_STROKE = 2.5;
const RING_RADIUS = (RING_SIZE - RING_STROKE) / 2;
const RING_LENGTH = 2 * Math.PI * RING_RADIUS;

function UsageWindowRow(props: {
  window: LimitPoolWindow;
  /** Cursor names some windows itself and leaves others unnamed (null). */
  label: string | null;
  now: number;
}) {
  const gt = useGT();
  const m = useMessages();
  const { window, now } = props;
  const remaining = Math.max(0, Math.min(100, window.remainingPercent));
  const nextReset = window.resets.find((reset) => reset.at > now);
  const resetsIn = nextReset ? formatResetsIn(nextReset.member.window, now, m) : null;
  const forecast = windowForecast(window, now);
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-baseline gap-2">
        {props.label !== null ? (
          <span className="font-medium text-foreground text-sm">{props.label}</span>
        ) : null}
        <span className="text-foreground/80 text-xs tabular-nums">
          {gt`${{ remaining }}% left`}
        </span>
        {resetsIn ? (
          <span className="ms-auto text-muted-foreground text-xs tabular-nums first-letter:uppercase">
            {resetsIn}
          </span>
        ) : null}
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-foreground/[0.08]">
        <div
          className="h-full rounded-full"
          style={{ width: `${remaining}%`, backgroundColor: remainingTone(remaining) }}
        />
      </div>
      {forecast ? (
        <div className="flex items-baseline gap-2 text-xs tabular-nums">
          <span
            className={cn(
              forecast.reserve >= 0 ? "text-muted-foreground" : "text-warning-foreground",
            )}
          >
            {forecast.reserve >= 0
              ? gt`${{ reserve: forecast.reserve }}% in reserve`
              : gt`${{ over: -forecast.reserve }}% over pace`}
          </span>
          <span className="ms-auto text-muted-foreground/70">
            {forecast.runsOutIn === null
              ? gt`Lasts until reset`
              : gt`Runs out in ${{ duration: formatDuration(forecast.runsOutIn, m) }}`}
          </span>
        </div>
      ) : null}
    </div>
  );
}

function UsageRing(props: { pool: LimitPool; now: number; onOpen: () => void }) {
  const gt = useGT();
  const m = useMessages();
  const navigate = useNavigate();
  const { isMobile, setOpenMobile } = useSidebarMobile();
  const { pool, now } = props;
  const headingId = useId();
  const windows = displayLimitWindows(pool);
  const label = providerClients.get(pool.driver)?.label ?? String(pool.driver);
  const plans = [...new Set(pool.accounts.flatMap((account) => account.plan ?? []))];
  // The ring follows whichever window runs shortest.
  const tightest = Math.max(0, Math.min(100, ...windows.map((window) => window.remainingPercent)));
  const openDetails = () => {
    if (isMobile) setOpenMobile(false);
    void navigate({ to: "/usage" });
  };
  return (
    <Popover onOpenChange={(open) => open && props.onOpen()}>
      <PopoverTrigger
        openOnHover
        delay={120}
        render={
          <SidebarMenuButton
            size="icon"
            aria-label={gt`${{ provider: label }} usage: ${{ remaining: tightest }}% left`}
          />
        }
      >
        <span className="relative flex size-7 items-center justify-center">
          <svg
            aria-hidden="true"
            viewBox={`0 0 ${RING_SIZE} ${RING_SIZE}`}
            className="absolute inset-0 size-7 -rotate-90"
          >
            <circle
              cx={RING_SIZE / 2}
              cy={RING_SIZE / 2}
              r={RING_RADIUS}
              fill="none"
              strokeWidth={RING_STROKE}
              className="stroke-foreground/12"
            />
            {tightest > 0 ? (
              <circle
                cx={RING_SIZE / 2}
                cy={RING_SIZE / 2}
                r={RING_RADIUS}
                fill="none"
                strokeWidth={RING_STROKE}
                strokeLinecap="round"
                stroke={remainingTone(tightest)}
                strokeDasharray={RING_LENGTH}
                strokeDashoffset={RING_LENGTH * (1 - tightest / 100)}
              />
            ) : null}
          </svg>
          <ProviderInstanceIcon
            driverKind={pool.driver}
            displayName={label}
            indicatorBackground="var(--sidebar)"
            className="size-3.5"
            iconClassName="size-3.5"
          />
        </span>
      </PopoverTrigger>
      <PopoverPopup
        side="top"
        align="start"
        sideOffset={8}
        width="md"
        // The dialog announces the provider it describes.
        aria-labelledby={headingId}
      >
        <div className="flex flex-col gap-3.5">
          <div className="flex items-baseline gap-3">
            <h2 id={headingId} className="font-medium text-base text-foreground">
              {label}
            </h2>
            {plans.length > 0 ? (
              <span className="ms-auto truncate text-muted-foreground text-sm">
                {plans.join(", ")}
              </span>
            ) : null}
          </div>
          {windows.map((window) => {
            const details =
              pool.driver === "cursor" ? cursorUsageWindowDetails(window.id, pool, m) : undefined;
            return (
              <UsageWindowRow
                key={`${window.kind}:${window.id}`}
                window={window}
                label={details?.label === null ? null : (details?.label ?? window.label)}
                now={now}
              />
            );
          })}
          <button
            type="button"
            className="-ms-1 flex w-fit cursor-pointer items-center gap-1 rounded-sm px-1 text-muted-foreground text-sm outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
            onClick={openDetails}
          >
            <ChevronRightIcon aria-hidden="true" className="size-3.5" />
            <T context="opens the usage page">Details</T>
          </button>
        </div>
      </PopoverPopup>
    </Popover>
  );
}

/**
 * One ring per provider that reports subscription limits, filled to what is left of its
 * shortest window. Hovering one shows every window, as the Usage page's limits do. With no
 * limits to show, `fallback` stands in, such as a plain link to the Usage page.
 */
export const SidebarUsageRings = memo(function SidebarUsageRings(props: { fallback?: ReactNode }) {
  const presentations = useAtomValue(environmentPresentations.presentationsWithProvidersAtom);
  const refreshProviders = useAtomCommand(serverEnvironment.refreshProviders, {
    reportFailure: false,
  });
  // Advanced when a popover opens, so the sidebar never repaints on a clock.
  const [now, setNow] = useState(() => Date.now());
  const pools = collectLimitPools(collectLimitAccounts(presentations), now).filter(
    (pool) => displayLimitWindows(pool).length > 0,
  );
  if (pools.length === 0) return props.fallback ?? null;
  const onOpen = () => {
    setNow(Date.now());
    for (const [environmentId, presentation] of presentations) {
      if (presentation.connection.phase !== "connected" || presentation.serverConfig === null)
        continue;
      // Automatic refreshes are throttled per environment, so hovering stays cheap.
      void refreshUsageLimits(
        environmentId,
        () => refreshProviders({ environmentId, input: { limitsOnly: true } }),
        true,
      ).catch(() => undefined);
    }
  };
  return (
    <SidebarMenuItem data-sidebar-usage-rings className="flex shrink-0 items-center">
      {pools.map((pool) => (
        <UsageRing key={pool.driver} pool={pool} now={now} onOpen={onOpen} />
      ))}
    </SidebarMenuItem>
  );
});
