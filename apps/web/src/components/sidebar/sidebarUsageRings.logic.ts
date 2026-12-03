import type { LimitPoolWindow } from "@t3tools/shared/usageLimits";

/** Healthy, getting low, nearly gone: the ring and bars share one scale. */
export function remainingTone(remaining: number) {
  if (remaining <= 15) return "var(--destructive)";
  if (remaining <= 40) return "var(--warning)";
  return "var(--success)";
}

/**
 * When this window's quota runs out at the pace spent so far, in ms from now, or null when it
 * lasts until the reset (or nothing says how fast it is going).
 */
export function runsOutIn(window: LimitPoolWindow, now: number): number | null {
  const resetAt = window.resets[0]?.at;
  if (window.paceRemainingPercent === null || resetAt === undefined || window.usedPercent <= 0)
    return null;
  const elapsed = 1 - window.paceRemainingPercent / 100;
  const untilReset = resetAt - now;
  if (elapsed <= 0 || elapsed >= 1 || untilReset <= 0) return null;
  // The window's length follows from how much of it is left; spend so far sets the rate.
  const elapsedMs = (untilReset / (1 - elapsed)) * elapsed;
  const runsOut = (window.remainingPercent / window.usedPercent) * elapsedMs;
  return runsOut < untilReset ? runsOut : null;
}
