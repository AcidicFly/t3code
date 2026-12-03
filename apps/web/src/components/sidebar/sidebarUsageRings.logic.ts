import { elapsedShare, type LimitPoolWindow, remainingPercent } from "@t3tools/shared/usageLimits";

/** The quota's color as it runs down: green, then amber, then red. */
export function remainingTone(remaining: number) {
  if (remaining <= 15) return "var(--destructive)";
  if (remaining <= 40) return "var(--warning)";
  return "var(--success)";
}

const MINUTE = 60_000;

export type WindowForecast = {
  /** Points of quota left beyond an even pace to the reset; negative when spending runs ahead. */
  readonly reserve: number;
  /** How long the rest lasts at the rate spent so far, or null when it lasts until the reset. */
  readonly runsOutIn: number | null;
};

/**
 * Where one account's window is heading at the rate it has been spent. Pooled windows mix
 * accounts on different clocks, and a used-up window has nothing left to project, so neither
 * gets a forecast.
 */
export function windowForecast(window: LimitPoolWindow, now: number): WindowForecast | null {
  const member = window.members.length === 1 ? window.members[0] : undefined;
  if (!member) return null;
  const usage = member.window;
  const resetsAt = usage.resetsAt === undefined ? Number.NaN : Date.parse(usage.resetsAt);
  const elapsed = elapsedShare(usage, now);
  if (
    !Number.isFinite(resetsAt) ||
    resetsAt <= now ||
    elapsed === null ||
    elapsed <= 0 ||
    usage.windowDurationMins === undefined
  ) {
    return null;
  }
  const remaining = remainingPercent(usage);
  if (remaining <= 0) return null;
  const used = 100 - remaining;
  const reserve = Math.round(remaining - (1 - elapsed) * 100);
  if (used <= 0) return { reserve, runsOutIn: null };
  const elapsedMs = elapsed * usage.windowDurationMins * MINUTE;
  const runsOut = (remaining / used) * elapsedMs;
  return { reserve, runsOutIn: runsOut < resetsAt - now ? runsOut : null };
}
