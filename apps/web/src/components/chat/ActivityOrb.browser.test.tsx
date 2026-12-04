import { expect, it, vi } from "vite-plus/test";

import { render } from "../../../test/render";
import { ActivityOrb } from "./ActivityOrb";

it("sets up its entrance once when its parent re-renders with the same mode", async () => {
  using setProperty = vi.spyOn(CSSStyleDeclaration.prototype, "setProperty");
  const entrances = () => setProperty.mock.calls.filter(([name]) => name === "--orb-rest").length;
  await using screen = await render(<ActivityOrb mode="think" scope="rerendered" />);
  expect(entrances()).toBe(1);
  // Setting up again would hand the orb off from itself, skipping its dance ahead.
  await screen.rerender(<ActivityOrb mode="think" scope="rerendered" />);
  expect(entrances()).toBe(1);
});

it("keeps exact dot pairing on the search-to-wait handoff at 1000ms", async () => {
  let now = 0;
  using _now = vi.spyOn(performance, "now").mockImplementation(() => now);
  await using screen = await render(<ActivityOrb mode="search" scope="handoff-parity" />);
  now = 1_000;
  await screen.rerender(<ActivityOrb mode="wait" scope="handoff-parity" />);
  const glides = Array.from(screen.container.querySelectorAll<HTMLElement>(".activity-orb-glide"));
  expect(glides).toHaveLength(3);
  // Near-tie permutation at 1000ms must preserve the exact +5.526px middle-dot glide offset.
  expect(Number.parseFloat(glides[1]!.style.getPropertyValue("--dot-gy"))).toBeCloseTo(5.526, 2);
});
