import { secondTick } from "@t3tools/client-runtime/clock";

/**
 * `tickTextContent` with an odometer: each character a tick changes rolls up into place. Assistive
 * tech reads a hidden copy of the whole text, not the separate characters. `.tick-roll` in
 * index.css pauses the roll offscreen and holds it still under reduced motion.
 */
export function tickRollingText(format: (nowMs: number) => string, live: boolean) {
  return (node: HTMLElement | null) => {
    if (!node) return;
    const doc = node.ownerDocument;
    const spoken = doc.createElement("span");
    spoken.className = "sr-only";
    const shown = doc.createElement("span");
    shown.className = "tick-roll select-none";
    shown.setAttribute("aria-hidden", "true");
    node.replaceChildren(spoken, shown);
    let text = "";
    let chars: string[] = [];
    const spans: HTMLSpanElement[] = [];
    const write = () => {
      const next = format(Date.now());
      if (next === text) return;
      const after = Array.from(next);
      // Compare from the end, so the seconds stay matched when a minute appears in front.
      const shift = chars.length - after.length;
      const roll = text !== "";
      text = next;
      spoken.textContent = next;

      // Resize at the front so right-aligned spans (seconds) stay in place without DOM churn.
      if (after.length > spans.length) {
        const addedCount = after.length - spans.length;
        const added: HTMLSpanElement[] = [];
        for (let i = 0; i < addedCount; i += 1) {
          added.push(doc.createElement("span"));
        }
        shown.prepend(...added);
        spans.unshift(...added);
      } else if (after.length < spans.length) {
        const removedCount = spans.length - after.length;
        for (let i = 0; i < removedCount; i += 1) {
          spans[i]!.remove();
        }
        spans.splice(0, removedCount);
      }

      for (let index = 0; index < after.length; index += 1) {
        const char = after[index]!;
        const span = spans[index]!;
        const previousIndex = index + shift;
        if (previousIndex >= 0 && chars[previousIndex] === char) {
          if (span.dataset.roll !== undefined) delete span.dataset.roll;
          continue;
        }
        span.textContent = char;
        // A space can't roll: it would collapse inside the inline-block a roll needs.
        if (roll && char.trim() !== "") {
          // Alternating keyframe names restart the roll in place without forcing a layout reflow.
          span.dataset.roll = span.dataset.roll === "a" ? "b" : "a";
        } else if (span.dataset.roll !== undefined) {
          delete span.dataset.roll;
        }
      }
      chars = after;
    };
    write();
    return live ? secondTick.subscribe(write) : undefined;
  };
}
