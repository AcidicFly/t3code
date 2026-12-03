import type { LimitPoolMember, LimitPoolWindow } from "@t3tools/shared/usageLimits";
import { describe, expect, it } from "vite-plus/test";

import { remainingTone, windowForecast } from "./sidebarUsageRings.logic";

const HOUR = 3_600_000;
const NOW = Date.parse("2026-12-03T12:00:00.000Z");

function member(input: {
  usedPercent: number;
  resetInHours?: number;
  durationHours?: number;
}): LimitPoolMember {
  return {
    account: { key: `account-${input.usedPercent}` } as LimitPoolMember["account"],
    refillPercent: 0,
    window: {
      id: "weekly",
      kind: "weekly",
      label: "Weekly",
      usedPercent: input.usedPercent,
      ...(input.resetInHours === undefined
        ? {}
        : { resetsAt: new Date(NOW + input.resetInHours * HOUR).toISOString() }),
      ...(input.durationHours === undefined
        ? {}
        : { windowDurationMins: input.durationHours * 60 }),
    },
  };
}

function poolWindow(members: readonly LimitPoolMember[]): LimitPoolWindow {
  return {
    id: "weekly",
    kind: "weekly",
    label: "Weekly",
    members,
    columns: [],
    usedPercent: 0,
    remainingPercent: 100,
    pace: null,
    paceRemainingPercent: null,
    resets: [],
  };
}

describe("windowForecast", () => {
  it("projects the run-out time from the spend so far", () => {
    // Half the 100h window is gone and 80% is spent: the last 20% lasts 12.5h at that rate.
    const window = poolWindow([member({ usedPercent: 80, resetInHours: 50, durationHours: 100 })]);
    expect(windowForecast(window, NOW)).toEqual({ reserve: -30, runsOutIn: 12.5 * HOUR });
  });

  it("lasts until the reset when spending is at or under pace", () => {
    expect(
      windowForecast(
        poolWindow([member({ usedPercent: 50, resetInHours: 50, durationHours: 100 })]),
        NOW,
      ),
    ).toEqual({ reserve: 0, runsOutIn: null });
    expect(
      windowForecast(
        poolWindow([member({ usedPercent: 0, resetInHours: 50, durationHours: 100 })]),
        NOW,
      ),
    ).toEqual({ reserve: 50, runsOutIn: null });
  });

  it("rounds the reserve against the exact pace", () => {
    // 1 minute into a 5h window with 30% spent: well ahead of pace, out in about 2 minutes.
    const window = poolWindow([
      member({ usedPercent: 30, resetInHours: 5 - 1 / 60, durationHours: 5 }),
    ]);
    const forecast = windowForecast(window, NOW);
    expect(forecast?.reserve).toBe(-30);
    expect(forecast?.runsOutIn).toBeCloseTo((70 / 30) * 60_000);
  });

  it("says nothing for a used-up window", () => {
    expect(
      windowForecast(
        poolWindow([member({ usedPercent: 100, resetInHours: 50, durationHours: 100 })]),
        NOW,
      ),
    ).toBeNull();
    expect(
      windowForecast(
        poolWindow([member({ usedPercent: 120, resetInHours: 50, durationHours: 100 })]),
        NOW,
      ),
    ).toBeNull();
  });

  it("says nothing without a clock, after the reset, or across pooled accounts", () => {
    expect(
      windowForecast(poolWindow([member({ usedPercent: 80, durationHours: 100 })]), NOW),
    ).toBeNull();
    expect(
      windowForecast(
        poolWindow([member({ usedPercent: 80, resetInHours: -1, durationHours: 100 })]),
        NOW,
      ),
    ).toBeNull();
    expect(
      windowForecast(
        poolWindow([
          member({ usedPercent: 80, resetInHours: 50, durationHours: 100 }),
          member({ usedPercent: 10, resetInHours: 10, durationHours: 100 }),
        ]),
        NOW,
      ),
    ).toBeNull();
  });
});

describe("remainingTone", () => {
  it("turns amber, then red, as the quota runs low", () => {
    expect(remainingTone(90)).toBe("var(--success)");
    expect(remainingTone(40)).toBe("var(--warning)");
    expect(remainingTone(15)).toBe("var(--destructive)");
  });
});
