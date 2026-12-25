import type { ProviderOptionDescriptor } from "@t3tools/contracts/model";
import type { ServerProviderUsageLimits } from "@t3tools/contracts/providerUsageLimits";
import { describe, expect, it } from "vite-plus/test";

import { paneModelChips, paneUsageRows } from "./ModelPickerPaneDetails.logic";

const now = Date.parse("2026-12-03T12:00:00.000Z");

describe("paneModelChips", () => {
  it("names what the model offers beyond its levels, and how its provider lists it", () => {
    const descriptors: ReadonlyArray<ProviderOptionDescriptor> = [
      {
        id: "effort",
        label: "Reasoning",
        type: "select",
        options: [
          { id: "low", label: "Low" },
          { id: "high", label: "High", isDefault: true },
        ],
      },
      { id: "ultracode", label: "Ultracode", type: "boolean" },
      { id: "fastMode", label: "Fast Mode", type: "boolean" },
      { id: "thinking", label: "Thinking", type: "boolean", currentValue: true },
      {
        id: "contextWindow",
        label: "Context Window",
        type: "select",
        options: [
          { id: "200k", label: "200K", isDefault: true },
          { id: "1m", label: "1M" },
        ],
      },
    ];
    expect(
      paneModelChips({
        descriptors,
        option: { slug: "opus", name: "Opus", badge: "new", isLegacy: true, isDefault: true },
      }),
    ).toEqual([
      { kind: "new" },
      { kind: "fast" },
      { kind: "option", id: "ultracode", label: "Ultracode" },
      { kind: "context", size: "1M" },
      { kind: "legacy" },
    ]);
  });

  it("counts a service tier as Fast only when it offers a choice", () => {
    const tier = (ids: ReadonlyArray<string>): ProviderOptionDescriptor => ({
      id: "serviceTier",
      label: "Service Tier",
      type: "select",
      options: ids.map((id) => ({ id, label: id })),
    });
    const option = { slug: "gpt", name: "GPT", subProvider: "Bedrock" };
    expect(paneModelChips({ descriptors: [tier(["default", "priority"])], option })).toEqual([
      { kind: "fast" },
      { kind: "backend", name: "Bedrock" },
    ]);
    expect(paneModelChips({ descriptors: [tier(["default"])], option: undefined })).toEqual([]);
  });
});

describe("paneUsageRows", () => {
  const limits = (windows: ServerProviderUsageLimits["windows"]): ServerProviderUsageLimits => ({
    checkedAt: "2026-12-03T11:59:00.000Z",
    windows,
  });

  it("keeps the two windows closest to running out, in the provider's order", () => {
    const rows = paneUsageRows(
      {
        kind: "instance",
        limits: limits([
          { id: "session", kind: "session", label: "Session", usedPercent: 40 },
          {
            id: "weekly",
            kind: "weekly",
            label: "Weekly",
            usedPercent: 10,
            resetsAt: "2026-12-05T12:00:00.000Z",
          },
          { id: "opus", kind: "weekly", label: "Weekly · Opus", usedPercent: 85 },
        ]),
      },
      "claude-opus",
      now,
    );
    expect(rows.map((row) => [row.id, row.remaining])).toEqual([
      ["session", 60],
      ["opus", 15],
    ]);
  });

  it("skips windows for other models and limits it cannot read", () => {
    const scoped = limits([
      { id: "all", kind: "weekly", label: "Weekly", usedPercent: 5 },
      { id: "fable", kind: "weekly", label: "Fable", usedPercent: 50, modelIds: ["fable"] },
    ]);
    expect(
      paneUsageRows({ kind: "instance", limits: scoped }, "opus", now).map((row) => row.id),
    ).toEqual(["all"]);
    expect(
      paneUsageRows(
        {
          kind: "instance",
          limits: { ...scoped, unavailable: { reason: "probeFailed" } },
        },
        "opus",
        now,
      ),
    ).toEqual([]);
    expect(
      paneUsageRows(
        { kind: "instance", limits: { ...scoped, needsUsageAccess: true } },
        "opus",
        now,
      ),
    ).toEqual([]);
    expect(paneUsageRows(null, "opus", now)).toEqual([]);
  });
});
