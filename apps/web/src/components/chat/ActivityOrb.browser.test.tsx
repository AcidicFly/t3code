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
