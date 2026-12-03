import type { LimitPoolWindow } from "@t3tools/shared/usageLimits";
import { describe, expect, it } from "vite-plus/test";

import { remainingTone, runsOutIn } from "./sidebarUsageRings.logic";

const HOUR = 3_600_000;
const NOW = 1_000 * HOUR;

function poolWindow(input: {
  usedPercent: number;
  paceRemainingPercent: number | null;
  resetInHours: number | null;
}): LimitPoolWindow {
  return {
    id: "weekly",
    kind: "weekly",
    label: "Weekly",
    members: [],
    columns: [],
    usedPercent: input.usedPercent,
    remainingPercent: 100 - input.usedPercent,
    pace: null,
    paceRemainingPercent: input.paceRemainingPercent,
    resets:
      input.resetInHours === null
        ? []
        : [{ member: null as never, at: NOW + input.resetInHours * HOUR, restoresPercent: 0 }],
  };
}

describe("runsOutIn", () => {
  it("projects the run-out time from the spend so far", () => {
    // Half the 100h window is gone and 80% is spent: the last 20% lasts 12.5h at that rate.
    const window = poolWindow({ usedPercent: 80, paceRemainingPercent: 50, resetInHours: 50 });
    expect(runsOutIn(window, NOW)).toBe(12.5 * HOUR);
  });

  it("lasts until the reset when spending is at or under pace", () => {
    expect(
      runsOutIn(poolWindow({ usedPercent: 50, paceRemainingPercent: 50, resetInHours: 50 }), NOW),
    ).toBeNull();
    expect(
      runsOutIn(poolWindow({ usedPercent: 10, paceRemainingPercent: 50, resetInHours: 50 }), NOW),
    ).toBeNull();
  });

  it("makes no projection without a pace, a reset, or any spend", () => {
    expect(
      runsOutIn(poolWindow({ usedPercent: 80, paceRemainingPercent: null, resetInHours: 50 }), NOW),
    ).toBeNull();
    expect(
      runsOutIn(poolWindow({ usedPercent: 80, paceRemainingPercent: 50, resetInHours: null }), NOW),
    ).toBeNull();
    expect(
      runsOutIn(poolWindow({ usedPercent: 0, paceRemainingPercent: 50, resetInHours: 50 }), NOW),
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
