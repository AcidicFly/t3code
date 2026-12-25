import { RegistryContext, useAtomValue } from "@effect/atom-react";
import { refreshUsageLimits } from "@t3tools/client-runtime/state/usage";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { UsageLimitSourceSnapshots } from "@t3tools/contracts/providerUsageLimits";
import type { ServerProvider } from "@t3tools/contracts/server";
import {
  collectLimitAccounts,
  collectLimitPools,
  displayLimitWindows,
  type LimitAccount,
  type LimitPool,
  type LimitPoolWindow,
} from "@t3tools/shared/usageLimits";
import {
  cursorUsageWindowDetails,
  formatDuration,
  formatResetsIn,
} from "@t3tools/shared/usageLimitsCopy";
import { useNavigate } from "@tanstack/react-router";
import * as Option from "effect/Option";
import * as Atom from "effect/reactivity/Atom";
import { T, useGT, useMessages } from "gt-react";
import { ChevronRightIcon } from "lucide-react";
import { memo, type ReactNode, use, useId, useState } from "react";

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

interface UsageRingEntry {
  readonly pool: LimitPool;
  // Kept in collectLimitAccounts order so open-time pooling cannot flip orderWindow tie-breaks.
  readonly rawAccounts: readonly LimitAccount[];
  readonly tightest: number;
}

interface LimitInputSlice {
  readonly label: string;
  readonly providers: readonly ServerProvider[] | undefined;
  readonly usageLimitSources: UsageLimitSourceSnapshots | undefined;
}

interface SidebarUsageRingsState {
  readonly inputs: ReadonlyMap<EnvironmentId, LimitInputSlice>;
  readonly entries: readonly UsageRingEntry[];
}

function sameLimitInputs(
  previous: ReadonlyMap<EnvironmentId, LimitInputSlice>,
  next: ReadonlyMap<EnvironmentId, LimitInputSlice>,
): boolean {
  if (previous.size !== next.size) return false;
  const prevEntries = previous.entries();
  for (const [environmentId, nextSlice] of next) {
    const prevEntry = prevEntries.next();
    if (prevEntry.done) return false;
    const [prevEnvironmentId, prevSlice] = prevEntry.value;
    if (
      prevEnvironmentId !== environmentId ||
      prevSlice.label !== nextSlice.label ||
      prevSlice.providers !== nextSlice.providers ||
      prevSlice.usageLimitSources !== nextSlice.usageLimitSources
    ) {
      return false;
    }
  }
  return true;
}

function sameAccountLimits(left: LimitAccount, right: LimitAccount): boolean {
  if (
    left.key !== right.key ||
    left.displayName !== right.displayName ||
    left.email !== right.email ||
    left.plan !== right.plan ||
    left.limits.checkedAt !== right.limits.checkedAt ||
    left.limits.windows.length !== right.limits.windows.length
  ) {
    return false;
  }
  for (let i = 0; i < left.limits.windows.length; i += 1) {
    const a = left.limits.windows[i]!;
    const b = right.limits.windows[i]!;
    if (
      a.id !== b.id ||
      a.kind !== b.kind ||
      a.label !== b.label ||
      a.usedPercent !== b.usedPercent ||
      a.resetsAt !== b.resetsAt ||
      a.windowDurationMins !== b.windowDurationMins
    ) {
      return false;
    }
  }
  return true;
}

function sameRingEntry(left: UsageRingEntry, right: UsageRingEntry): boolean {
  if (
    left.tightest !== right.tightest ||
    left.pool.driver !== right.pool.driver ||
    left.rawAccounts.length !== right.rawAccounts.length ||
    left.pool.accounts.length !== right.pool.accounts.length ||
    left.pool.windows.length !== right.pool.windows.length
  ) {
    return false;
  }
  for (let i = 0; i < left.rawAccounts.length; i += 1) {
    if (!sameAccountLimits(left.rawAccounts[i]!, right.rawAccounts[i]!)) return false;
  }
  for (let i = 0; i < left.pool.accounts.length; i += 1) {
    if (!sameAccountLimits(left.pool.accounts[i]!, right.pool.accounts[i]!)) return false;
  }
  for (let i = 0; i < left.pool.windows.length; i += 1) {
    const a = left.pool.windows[i]!;
    const b = right.pool.windows[i]!;
    if (
      a.id !== b.id ||
      a.kind !== b.kind ||
      a.label !== b.label ||
      a.remainingPercent !== b.remainingPercent
    ) {
      return false;
    }
  }
  return true;
}

// Filters out connection/model/config churn so the sidebar only repaints when usage limits change.
const sidebarUsageRingsAtom = Atom.make((get): SidebarUsageRingsState => {
  const previous = Option.getOrNull(get.self<SidebarUsageRingsState>());
  const presentations = get(environmentPresentations.presentationsWithProvidersAtom);
  const inputs = new Map<EnvironmentId, LimitInputSlice>();
  for (const [environmentId, presentation] of presentations) {
    inputs.set(environmentId, {
      label: presentation.entry.target.label,
      providers: presentation.serverConfig?.providers,
      usageLimitSources: presentation.serverConfig?.usageLimitSources,
    });
  }
  if (previous !== null && sameLimitInputs(previous.inputs, inputs)) {
    return previous;
  }

  const prevByDriver =
    previous === null ? null : new Map(previous.entries.map((entry) => [entry.pool.driver, entry]));
  const accounts = collectLimitAccounts(presentations);
  const rawAccountsByDriver = new Map<LimitPool["driver"], LimitAccount[]>();
  for (const account of accounts) {
    const list = rawAccountsByDriver.get(account.driver);
    if (list) list.push(account);
    else rawAccountsByDriver.set(account.driver, [account]);
  }
  const rawPools = collectLimitPools(accounts, Date.now());
  const entries: UsageRingEntry[] = [];
  let changed = previous === null;
  for (const pool of rawPools) {
    const windows = displayLimitWindows(pool);
    if (windows.length === 0) continue;
    let tightest = 100;
    for (const window of windows) {
      if (window.remainingPercent < tightest) tightest = window.remainingPercent;
    }
    tightest = Math.max(0, tightest);
    const candidate: UsageRingEntry = {
      pool,
      rawAccounts: rawAccountsByDriver.get(pool.driver) ?? pool.accounts,
      tightest,
    };
    const prior = prevByDriver?.get(pool.driver);
    if (prior !== undefined && sameRingEntry(prior, candidate)) {
      entries.push(prior);
    } else {
      changed = true;
      entries.push(candidate);
    }
  }
  if (!changed && previous !== null && entries.length === previous.entries.length) {
    for (let i = 0; i < entries.length; i += 1) {
      if (entries[i] !== previous.entries[i]) {
        changed = true;
        break;
      }
    }
  } else {
    changed = true;
  }
  if (!changed && previous !== null) {
    return { inputs, entries: previous.entries };
  }
  return { inputs, entries };
}).pipe(Atom.withLabel("sidebar-usage-rings"));

const sidebarUsageRingEntriesAtom = Atom.make((get) => get(sidebarUsageRingsAtom).entries).pipe(
  Atom.withLabel("sidebar-usage-ring-entries"),
);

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

// Mounted only while the popover portal is open, keeping closed sidebar rings free of hooks and row work.
function UsageRingPopoverContent(props: {
  pool: LimitPool;
  rawAccounts: readonly LimitAccount[];
  now: number;
  headingId: string;
  label: string;
}) {
  const m = useMessages();
  const navigate = useNavigate();
  const { isMobile, setOpenMobile } = useSidebarMobile();
  const { now, headingId, label } = props;
  const pool = collectLimitPools(props.rawAccounts, now)[0] ?? props.pool;
  const windows = displayLimitWindows(pool);
  const plans = [...new Set(pool.accounts.flatMap((account) => account.plan ?? []))];
  const openDetails = () => {
    if (isMobile) setOpenMobile(false);
    void navigate({ to: "/usage" });
  };
  return (
    <div className="flex flex-col gap-3.5">
      <div className="flex items-baseline gap-3">
        <h2 id={headingId} className="font-medium text-base text-foreground">
          {label}
        </h2>
        {plans.length > 0 ? (
          <span className="ms-auto truncate text-muted-foreground text-sm">{plans.join(", ")}</span>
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
  );
}

const UsageRing = memo(function UsageRing(props: { entry: UsageRingEntry; onOpen: () => void }) {
  const gt = useGT();
  const { entry, onOpen } = props;
  const { pool, tightest } = entry;
  const headingId = useId();
  // Advanced only when this ring's popover opens, so siblings and the sidebar stay idle.
  const [openedAt, setOpenedAt] = useState(() => Date.now());
  const label = providerClients.get(pool.driver)?.label ?? String(pool.driver);
  return (
    <Popover
      onOpenChange={(open) => {
        if (!open) return;
        setOpenedAt(Date.now());
        onOpen();
      }}
    >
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
        <UsageRingPopoverContent
          pool={pool}
          rawAccounts={entry.rawAccounts}
          now={openedAt}
          headingId={headingId}
          label={label}
        />
      </PopoverPopup>
    </Popover>
  );
});

/**
 * One ring per provider that reports subscription limits, filled to what is left of its
 * shortest window. Hovering one shows every window, as the Usage page's limits do. With no
 * limits to show, `fallback` stands in, such as a plain link to the Usage page.
 */
export const SidebarUsageRings = memo(function SidebarUsageRings(props: { fallback?: ReactNode }) {
  const entries = useAtomValue(sidebarUsageRingEntriesAtom);
  const registry = use(RegistryContext);
  const refreshProviders = useAtomCommand(serverEnvironment.refreshProviders, {
    reportFailure: false,
  });
  if (entries.length === 0) return props.fallback ?? null;
  const onOpen = () => {
    const presentations = registry.get(environmentPresentations.presentationsWithProvidersAtom);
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
      {entries.map((entry) => (
        <UsageRing key={entry.pool.driver} entry={entry} onOpen={onOpen} />
      ))}
    </SidebarMenuItem>
  );
});
