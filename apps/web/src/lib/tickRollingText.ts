import { secondTick } from "@t3tools/client-runtime/clock";

/**
 * `tickTextContent` with an odometer: each character a tick changes rolls up into place. Assistive
 * tech reads a hidden copy of the whole text, not the separate characters. `.tick-roll` in
 * index.css pauses the roll offscreen and holds it still under reduced motion.
 */
export function tickRollingText(format: (nowMs: number) => string, live: boolean) {
  return (node: HTMLElement | null) => {
    if (!node) return;
    const spoken = node.ownerDocument.createElement("span");
    spoken.className = "sr-only";
    const shown = node.ownerDocument.createElement("span");
    shown.className = "tick-roll select-none";
    shown.setAttribute("aria-hidden", "true");
    node.replaceChildren(spoken, shown);
    let text = "";
    const write = () => {
      const next = format(Date.now());
      if (next === text) return;
      const before = Array.from(text);
      const after = Array.from(next);
      // Compare from the end, so the seconds stay matched when a minute appears in front.
      const shift = before.length - after.length;
      const roll = text !== "";
      text = next;
      spoken.textContent = next;
      shown.replaceChildren(
        ...after.map((char, index) => {
          const span = node.ownerDocument.createElement("span");
          span.textContent = char;
          // A space can't roll: it would collapse inside the inline-block a roll needs.
          if (roll && char.trim() !== "" && before[index + shift] !== char) {
            span.dataset.roll = "";
          }
          return span;
        }),
      );
    };
    write();
    return live ? secondTick.subscribe(write) : undefined;
  };
}
