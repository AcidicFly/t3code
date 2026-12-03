import type { CSSProperties } from "react";
import { useState } from "react";

import { observeVisibleAnimation } from "~/lib/visibleAnimation";
import type { WorkEntryIconName } from "./TimelineToolActivityIcon";

/**
 * What the orbs are showing. Every mode places the same three dots, so a change of mode glides
 * them into the new formation instead of swapping icons.
 */
export type ActivityOrbMode =
  | "think"
  | "run"
  | "read"
  | "edit"
  | "search"
  | "web"
  | "agent"
  | "work";

/** A dot's distance from the center in px, its angle in degrees, and its scale. */
type Dot = readonly [radius: number, angle: number, scale: number];

type Formation = {
  /** Turns per spin cycle: 0 holds still, negative turns the other way. Whole numbers only. */
  spin: number;
  dots: readonly [Dot, Dot, Dot];
};

const FORMATIONS: Record<ActivityOrbMode, Formation> = {
  // A trail of shrinking dots circling: the model is thinking.
  think: {
    spin: 1,
    dots: [
      [4.5, -90, 1],
      [4.5, 30, 0.78],
      [4.5, 150, 0.56],
    ],
  },
  // A row pulsing left to right, like a prompt waiting on output.
  run: {
    spin: 0,
    dots: [
      [5, 180, 0.9],
      [0, 0, 0.9],
      [5, 0, 0.9],
    ],
  },
  // A column pulsing top to bottom, like lines being read.
  read: {
    spin: 0,
    dots: [
      [5, -90, 0.9],
      [0, 0, 0.9],
      [5, 90, 0.9],
    ],
  },
  // A rising stroke, like a pen.
  edit: {
    spin: 0,
    dots: [
      [5, 135, 0.9],
      [0, 0, 0.9],
      [5, -45, 0.9],
    ],
  },
  // One dot sweeping round a larger one, like radar.
  search: {
    spin: 2,
    dots: [
      [0, 0, 1.25],
      [5.5, -90, 0.72],
      [5.5, -90, 0],
    ],
  },
  // A wide ring turning the other way.
  web: {
    spin: -1,
    dots: [
      [5.5, -90, 0.8],
      [5.5, 30, 0.8],
      [5.5, 150, 0.8],
    ],
  },
  // Two dots orbiting a central one: work handed to another agent.
  agent: {
    spin: 1,
    dots: [
      [5, 0, 0.78],
      [0, 0, 1.2],
      [5, 180, 0.78],
    ],
  },
  work: {
    spin: 1,
    dots: [
      [4, -90, 0.9],
      [4, 30, 0.9],
      [4, 150, 0.9],
    ],
  },
};

export function activityOrbMode(icon: WorkEntryIconName | undefined): ActivityOrbMode {
  switch (icon) {
    case "brain":
      return "think";
    case "terminal":
    case "hammer":
    case "wrench":
    case "code":
      return "run";
    case "eye":
      return "read";
    case "square-pen":
      return "edit";
    case "search":
      return "search";
    case "globe":
    case "browser":
      return "web";
    case "bot":
      return "agent";
    default:
      return "work";
  }
}

function formationVars(prefix: "to" | "from", formation: Formation) {
  const vars: Record<string, string | number> = { [`--orb-${prefix}-spin`]: formation.spin };
  formation.dots.forEach(([radius, angle, scale], index) => {
    vars[`--orb-${prefix}-d${index + 1}-r`] = `${radius}px`;
    vars[`--orb-${prefix}-d${index + 1}-a`] = `${angle}deg`;
    vars[`--orb-${prefix}-d${index + 1}-s`] = scale;
  });
  return vars;
}

/**
 * A new orb starts from the one still showing, or shown this recently, so the next row's dots
 * glide on from where the last row's were; a fresh one grows in instead.
 */
const HANDOFF_MS = 1500;
let lastShown: { mode: ActivityOrbMode; at: number; live: boolean } | null = null;

/**
 * The live row's icon while a model works. Its loops are stepped like the row's shimmer and
 * pause offscreen, under reduced motion, and in a hidden window.
 */
export function ActivityOrb(props: { mode: ActivityOrbMode }) {
  const [from] = useState(() =>
    lastShown &&
    (lastShown.live || performance.now() - lastShown.at < HANDOFF_MS) &&
    lastShown.mode !== props.mode
      ? lastShown.mode
      : null,
  );
  return (
    <span
      aria-hidden="true"
      className="activity-orb"
      data-orb-mode={props.mode}
      data-orb-from={from ?? "none"}
      style={
        {
          ...formationVars("to", FORMATIONS[props.mode]),
          ...(from ? formationVars("from", FORMATIONS[from]) : {}),
        } as CSSProperties
      }
      ref={(element) => {
        const { mode } = props;
        lastShown = { mode, at: performance.now(), live: true };
        const stopObserving = observeVisibleAnimation(element);
        return () => {
          stopObserving?.();
          if (lastShown?.mode === mode) lastShown = { mode, at: performance.now(), live: false };
        };
      }}
    >
      <span className="activity-orb-dot" />
      <span className="activity-orb-dot" />
      <span className="activity-orb-dot" />
    </span>
  );
}
