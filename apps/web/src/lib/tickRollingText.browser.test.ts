import { expect, it, vi } from "vite-plus/test";

import { fakeTimers } from "../../test/render";
import { tickRollingText } from "./tickRollingText";

const rolled = (node: HTMLElement) =>
  Array.from(node.querySelectorAll<HTMLElement>("[data-roll]"), (char) => char.textContent);

it("rolls only the characters a tick changes and reads the whole text once", () => {
  using _timers = fakeTimers();
  vi.setSystemTime(new Date("2026-12-03T10:00:00.000Z"));
  const startedAt = Date.parse("2026-12-03T09:59:02.000Z");
  const node = document.createElement("span");
  using cleanup = new DisposableStack();
  cleanup.defer(
    tickRollingText((nowMs) => `${Math.round((nowMs - startedAt) / 1_000)}s`, true)(node) ??
      (() => undefined),
  );

  const spoken = node.querySelector(".sr-only")!;
  const shown = node.querySelector<HTMLElement>('[aria-hidden="true"]')!;
  expect(spoken.textContent).toBe("58s");
  expect(shown.textContent).toBe("58s");
  // The first text is just written; nothing rolls in on mount.
  expect(rolled(node)).toEqual([]);
  const initialSpans = Array.from(shown.children);

  vi.advanceTimersByTime(1_000);
  expect(spoken.textContent).toBe("59s");
  expect(shown.textContent).toBe("59s");
  expect(rolled(node)).toEqual(["9"]);
  // Spans are updated in place instead of recreating the whole character strip every tick.
  expect(shown.children).toHaveLength(initialSpans.length);
  for (const [index, span] of initialSpans.entries()) {
    expect(shown.children[index]).toBe(span);
  }
  const firstRoll = (initialSpans[1] as HTMLElement).dataset.roll;

  vi.advanceTimersByTime(1_000);
  expect(spoken.textContent).toBe("60s");
  expect(rolled(node)).toEqual(["6", "0"]);
  expect(shown.children).toHaveLength(initialSpans.length);
  for (const [index, span] of initialSpans.entries()) {
    expect(shown.children[index]).toBe(span);
  }
  expect((initialSpans[1] as HTMLElement).dataset.roll).not.toBe(firstRoll);

  cleanup.dispose();
  vi.advanceTimersByTime(1_000);
  expect(spoken.textContent).toBe("60s");
});

it("keeps the seconds matched when a unit appears in front, and never rolls a space", () => {
  using _timers = fakeTimers();
  vi.setSystemTime(new Date("2026-12-03T10:00:00.000Z"));
  const texts = ["9s", "1m 9s"];
  const node = document.createElement("span");
  using cleanup = new DisposableStack();
  cleanup.defer(tickRollingText(() => texts.shift() ?? "1m 9s", true)(node) ?? (() => undefined));
  const shown = node.querySelector<HTMLElement>('[aria-hidden="true"]')!;
  const tailSpans = Array.from(shown.children);

  vi.advanceTimersByTime(1_000);
  expect(node.querySelector(".sr-only")!.textContent).toBe("1m 9s");
  // "9s" still ends the text, so only the new minute rolls in and the trailing spans stay put.
  expect(rolled(node)).toEqual(["1", "m"]);
  const trailingStart = shown.children.length - tailSpans.length;
  for (const [index, span] of tailSpans.entries()) {
    expect(shown.children[trailingStart + index]).toBe(span);
  }
});
