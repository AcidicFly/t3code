import type { CSSProperties } from "react";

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
  const vars: Record<string, string> = {};
  formation.dots.forEach(([radius, angle, scale], index) => {
    vars[`--orb-${prefix}-d${index + 1}-r`] = `${radius}px`;
    vars[`--orb-${prefix}-d${index + 1}-a`] = `${angle}deg`;
    vars[`--orb-${prefix}-d${index + 1}-s`] = String(scale);
  });
  return vars;
}

/** The spin's cycle and steps, and the glide between formations. Keep in step with index.css. */
const SPIN_MS = 1600;
const SPIN_STEPS = 32;
const GLIDE_MS = 640;

/**
 * A new orb starts from the one still showing in the same timeline, or shown there this
 * recently, so the next row's dots glide on from where the last row's were; a fresh one grows in.
 */
const HANDOFF_MS = 1500;

type ShownOrb = {
  mode: ActivityOrbMode;
  /** `performance.now()` when it appeared, and when it went. */
  shownAt: number;
  endedAt: number | null;
  /** How far into a spin cycle it started, in ms. */
  phase: number;
  /** The turn it settled from, in degrees. */
  settleFrom: number;
};
const lastShown = new Map<string, ShownOrb>();

function wrap(value: number, period: number) {
  return ((value % period) + period) % period;
}

/** How far an orb's formation had turned at `at`, in degrees. Offscreen pauses are ignored. */
function turnAt(orb: ShownOrb, at: number) {
  const elapsed = Math.max(0, at - orb.shownAt);
  // The glide eases out like cubic-bezier(0.22, 1, 0.36, 1), an ease-out quint.
  const settling = orb.settleFrom * (1 - Math.min(1, elapsed / GLIDE_MS)) ** 5;
  const spin = FORMATIONS[orb.mode].spin;
  if (spin === 0) return settling;
  const step = Math.floor((wrap(orb.phase + elapsed, SPIN_MS) / SPIN_MS) * SPIN_STEPS);
  return settling + (step / SPIN_STEPS) * 360 * spin;
}

type Handoff = { from: ActivityOrbMode; phase: number; settleFrom: number };

/**
 * Where a new orb picks up. A spinning formation starts its cycle at the angle the last one had
 * reached; a still one starts turned that far and settles upright as its dots glide.
 */
function handoff(scope: string, mode: ActivityOrbMode, now: number): Handoff | null {
  const last = lastShown.get(scope);
  if (!last || (last.endedAt !== null && now - last.endedAt > HANDOFF_MS)) return null;
  const turn = turnAt(last, last.endedAt ?? now);
  const spin = FORMATIONS[mode].spin;
  if (spin === 0) {
    const settleFrom = wrap(turn, 360);
    return {
      from: last.mode,
      phase: 0,
      settleFrom: settleFrom > 180 ? settleFrom - 360 : settleFrom,
    };
  }
  // Mid-step, so the stepped spin lands on the angle rather than a step either side of it.
  const step = Math.round(wrap(turn / (360 * spin), 1) * SPIN_STEPS) % SPIN_STEPS;
  return { from: last.mode, phase: ((step + 0.5) / SPIN_STEPS) * SPIN_MS, settleFrom: 0 };
}

/**
 * The live row's icon while a model works. The formation spins on the compositor and pauses
 * when it holds still and wherever the row's `--visible-animation-state` pauses it; the dots'
 * positions change only while gliding between formations. Give each mode its own key, so a
 * change of mode hands off like the next row does.
 */
export function ActivityOrb(props: {
  mode: ActivityOrbMode;
  /** The timeline this orb belongs to; side-by-side chats keep their own handoffs. */
  scope: string;
}) {
  const formation = FORMATIONS[props.mode];
  return (
    <span
      aria-hidden="true"
      className="activity-orb"
      data-orb-mode={props.mode}
      data-orb-still={formation.spin === 0 ? "true" : undefined}
      style={{ "--orb-spin": formation.spin, ...formationVars("to", formation) } as CSSProperties}
      ref={(element) => {
        if (!element) return;
        const { mode, scope } = props;
        const now = performance.now();
        // Set before the orb's first style, so its starting style is the last orb's.
        const start = handoff(scope, mode, now);
        if (start) {
          element.dataset.orbFrom = start.from;
          for (const [name, value] of Object.entries(
            formationVars("from", FORMATIONS[start.from]),
          )) {
            element.style.setProperty(name, value);
          }
          element.style.setProperty("--orb-settle-from", `${start.settleFrom}deg`);
          element.style.setProperty("--orb-phase", `${-start.phase}ms`);
        }
        const shown: ShownOrb = {
          mode,
          shownAt: now,
          endedAt: null,
          phase: start?.phase ?? 0,
          settleFrom: start?.settleFrom ?? 0,
        };
        lastShown.set(scope, shown);
        return () => {
          shown.endedAt = performance.now();
          // Past the handoff window an entry says nothing, so it goes.
          for (const [key, entry] of lastShown) {
            if (entry.endedAt !== null && shown.endedAt - entry.endedAt > HANDOFF_MS) {
              lastShown.delete(key);
            }
          }
        };
      }}
    >
      <span className="activity-orb-spin">
        <span className="activity-orb-dot" />
        <span className="activity-orb-dot" />
        <span className="activity-orb-dot" />
      </span>
    </span>
  );
}
