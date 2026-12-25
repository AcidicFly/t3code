import { type CSSProperties, memo } from "react";

import type { WorkEntryIconName } from "@t3tools/client-runtime/work-log/entry-icon";

/**
 * What the orb is showing. Each mode is a little dance for the same three dots, and a change of
 * mode springs the dots from wherever they are into the next one, so activities flow together.
 */
export type ActivityOrbMode =
  | "think"
  | "run"
  | "read"
  | "edit"
  | "search"
  | "web"
  | "agent"
  | "work"
  | "compact"
  | "wait";

/** A dot's offset from the orb's center in px, and its scale. */
type Pose = readonly [x: number, y: number, scale: number];

type Bezier = readonly [x1: number, y1: number, x2: number, y2: number];

type Swing = {
  /** The dot swings from here to `to` and back, over and over. */
  from: Pose;
  to: Pose;
  /** How far it trails the first dot, as a fraction of a swing there and back. */
  lag?: number;
};

type Dance = {
  /** One swing from `from` to `to`, in ms. */
  swingMs: number;
  swingEase: Bezier;
  /** Ms per turn of the whole formation: negative turns the other way, null holds it still. */
  turnMs: number | null;
  /** How many ways round a still formation looks the same, so it settles at the nearest one. */
  symmetry: number;
  dots: readonly [Swing, Swing, Swing];
};

const SINE: Bezier = [0.37, 0, 0.63, 1];

function polar(radius: number, degrees: number, scale = 1): Pose {
  const angle = (degrees * Math.PI) / 180;
  return [radius * Math.cos(angle), radius * Math.sin(angle), scale];
}

const DANCES: Record<ActivityOrbMode, Dance> = {
  // A triangle that turns while it breathes, gathering into a huddle and bursting back out.
  think: {
    swingMs: 360,
    swingEase: [0.45, 0, 0.55, 1],
    turnMs: 2000,
    symmetry: 3,
    dots: [
      { from: polar(5.5, -90), to: polar(1.6, -90) },
      { from: polar(5.5, 30), to: polar(1.6, 30) },
      { from: polar(5.5, 150), to: polar(1.6, 150) },
    ],
  },
  // A row with a wave rolling through it, left to right.
  run: {
    swingMs: 620,
    swingEase: SINE,
    turnMs: null,
    symmetry: 2,
    dots: [
      { from: [-5, 2.5, 1], to: [-5, -2.5, 1] },
      { from: [0, 2.5, 1], to: [0, -2.5, 1], lag: 0.17 },
      { from: [5, 2.5, 1], to: [5, -2.5, 1], lag: 0.34 },
    ],
  },
  // A column swaying side to side, like eyes running down a page.
  read: {
    swingMs: 620,
    swingEase: SINE,
    turnMs: null,
    symmetry: 2,
    dots: [
      { from: [-2.5, -5, 1], to: [2.5, -5, 1] },
      { from: [-2.5, 0, 1], to: [2.5, 0, 1], lag: 0.17 },
      { from: [-2.5, 5, 1], to: [2.5, 5, 1], lag: 0.34 },
    ],
  },
  // A rising stroke that bunches and stretches along itself, like a pen at work.
  edit: {
    swingMs: 440,
    swingEase: SINE,
    turnMs: null,
    symmetry: 2,
    dots: [
      { from: polar(6, 135), to: polar(3.5, 135) },
      { from: polar(1, 135), to: polar(1, -45), lag: 0.12 },
      { from: polar(3.5, -45), to: polar(6, -45), lag: 0.24 },
    ],
  },
  // Two dots sweeping round a larger one, like radar.
  search: {
    swingMs: 420,
    swingEase: SINE,
    turnMs: 1200,
    symmetry: 1,
    dots: [
      { from: [0, 0, 1.25], to: [0, 0, 1.5] },
      { from: polar(4.5, -90), to: polar(6, -90) },
      { from: polar(4.5, 90, 0.75), to: polar(6, 90, 0.75), lag: 0.5 },
    ],
  },
  // A wide triangle turning the other way, its corners wobbling in turn.
  web: {
    swingMs: 380,
    swingEase: SINE,
    turnMs: -2400,
    symmetry: 3,
    dots: [
      { from: polar(4.5, -90), to: polar(6, -90) },
      { from: polar(4.5, 30), to: polar(6, 30), lag: 1 / 3 },
      { from: polar(4.5, 150), to: polar(6, 150), lag: 2 / 3 },
    ],
  },
  // Two dots orbiting a larger one, drifting in and out: work handed to another agent.
  agent: {
    swingMs: 480,
    swingEase: SINE,
    turnMs: 1500,
    symmetry: 2,
    dots: [
      { from: polar(6, 0, 0.85), to: polar(4, 0, 0.85) },
      { from: [0, 0, 1.35], to: [0, 0, 1.35] },
      { from: polar(6, 180, 0.85), to: polar(4, 180, 0.85), lag: 0.5 },
    ],
  },
  // A triangle tumbling slowly, its corners breathing in turn.
  work: {
    swingMs: 500,
    swingEase: SINE,
    turnMs: 2600,
    symmetry: 3,
    dots: [
      { from: polar(5, -90), to: polar(3.5, -90) },
      { from: polar(5, 30), to: polar(3.5, 30), lag: 1 / 3 },
      { from: polar(5, 150), to: polar(3.5, 150), lag: 2 / 3 },
    ],
  },
  // Waiting on work in the background: a row of dots swelling in turn, patient but awake.
  wait: {
    swingMs: 700,
    swingEase: SINE,
    turnMs: null,
    symmetry: 2,
    dots: [
      { from: [-5, 0, 0.6], to: [-5, 0, 1.3] },
      { from: [0, 0, 0.6], to: [0, 0, 1.3], lag: 0.2 },
      { from: [5, 0, 0.6], to: [5, 0, 1.3], lag: 0.4 },
    ],
  },
  // Context compaction: the outer dots squeeze into the middle one, which swells as it takes
  // them in, then they pop back out. It lingers at each end, like a held breath.
  compact: {
    swingMs: 620,
    swingEase: [0.7, 0, 0.3, 1],
    turnMs: null,
    symmetry: 2,
    dots: [
      { from: [-6, 0, 1], to: [-0.8, 0, 0.7] },
      { from: [0, 0, 1], to: [0, 0, 1.7] },
      { from: [6, 0, 1], to: [0.8, 0, 0.7] },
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

/** Orbs in the same thread hand off to each other; those elsewhere keep to themselves. */
export function activityOrbScope(
  thread: { environmentId: string; threadId: string } | null | undefined,
) {
  return thread ? `${thread.environmentId}:${thread.threadId}` : "draft";
}

/**
 * The spring a new orb's dots ride in on, sampled once for CSS's `linear()` and for modelling a
 * handoff here, so both agree. It overshoots a little, for a bit of bounce.
 */
const GLIDE_MS = 720;
const GLIDE_STEPS = 40;
// Matches the sampled spring in index.css (`.activity-orb --orb-glide-ease`) so handoffs agree.
const GLIDE_SAMPLES = Array.from({ length: GLIDE_STEPS + 1 }, (_, index) => {
  if (index === GLIDE_STEPS) return 1;
  const t = index / GLIDE_STEPS;
  const damping = 0.6;
  const stiffness = 10;
  const damped = stiffness * Math.sqrt(1 - damping ** 2);
  const decay = Math.exp(-damping * stiffness * t);
  const value =
    1 - decay * (Math.cos(damped * t) + ((damping * stiffness) / damped) * Math.sin(damped * t));
  return Math.round(value * 1000) / 1000;
});

function glideProgress(elapsed: number) {
  const position = Math.min(1, Math.max(0, elapsed / GLIDE_MS)) * GLIDE_STEPS;
  const index = Math.floor(position);
  if (index >= GLIDE_STEPS) return 1;
  const start = GLIDE_SAMPLES[index]!;
  return start + (GLIDE_SAMPLES[index + 1]! - start) * (position - index);
}

/** CSS's cubic-bezier(), for modelling a swing at a given moment. */
function cubicBezier([x1, y1, x2, y2]: Bezier) {
  const cx = 3 * x1;
  const bx = 3 * (x2 - x1) - cx;
  const ax = 1 - cx - bx;
  const cy = 3 * y1;
  const by = 3 * (y2 - y1) - cy;
  const ay = 1 - cy - by;
  const sampleX = (t: number) => ((ax * t + bx) * t + cx) * t;
  const sampleY = (t: number) => ((ay * t + by) * t + cy) * t;
  return (x: number) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let low = 0;
    let high = 1;
    let t = x;
    for (let step = 0; step < 24; step += 1) {
      if (sampleX(t) < x) low = t;
      else high = t;
      t = (low + high) / 2;
    }
    return sampleY(t);
  };
}

const swingEases = new Map<Bezier, (x: number) => number>();
function swingEase(dance: Dance) {
  let ease = swingEases.get(dance.swingEase);
  if (!ease) {
    ease = cubicBezier(dance.swingEase);
    swingEases.set(dance.swingEase, ease);
  }
  return ease;
}

/** Where a dot starts its swing, as a fraction of a swing there and back. */
function swingOffset(swing: Swing) {
  return (1 - (swing.lag ?? 0)) % 1;
}

/** A dot's pose `elapsed` ms into its dance, as the CSS animation places it. */
function swingPose(dance: Dance, swing: Swing, elapsed: number): Pose {
  const local = elapsed + swingOffset(swing) * 2 * dance.swingMs;
  const iteration = Math.floor(local / dance.swingMs);
  const progress = local / dance.swingMs - iteration;
  // Alternate iterations play back from `to`, and the easing follows the direction of play.
  const eased = swingEase(dance)(iteration % 2 === 0 ? progress : 1 - progress);
  const [fx, fy, fs] = swing.from;
  const [tx, ty, ts] = swing.to;
  return [fx + (tx - fx) * eased, fy + (ty - fy) * eased, fs + (ts - fs) * eased];
}

/** How far each dot starts from its dance, springing back to it: px offsets and a scale. */
type Glide = readonly [dx: number, dy: number, scale: number];

type ShownOrb = {
  mode: ActivityOrbMode;
  /** `performance.now()` when it appeared, and when it went. */
  shownAt: number;
  endedAt: number | null;
  /** The formation's resting turn and how far off it started, in degrees. */
  rest: number;
  settleFrom: number;
  glides: readonly [Glide, Glide, Glide];
};

/**
 * A new orb starts from the one still showing in the same timeline, or shown there this
 * recently, so the next row's dots spring on from where the last row's were; a fresh one bursts
 * out of its center.
 */
const HANDOFF_MS = 1500;
const lastShown = new Map<string, ShownOrb>();

function wrap(value: number, period: number) {
  return ((value % period) + period) % period;
}

/** The formation's turn and each dot's pose in it, at `at`. Offscreen pauses are ignored. */
function orbAt(orb: ShownOrb, at: number) {
  const dance = DANCES[orb.mode];
  const elapsed = Math.max(0, at - orb.shownAt);
  const glide = glideProgress(elapsed);
  const turn =
    dance.turnMs === null
      ? orb.rest + orb.settleFrom * (1 - glide)
      : orb.rest + (360 * elapsed) / dance.turnMs;
  const poses = dance.dots.map((swing, index): Pose => {
    const [x, y, scale] = swingPose(dance, swing, elapsed);
    const [dx, dy, ds] = orb.glides[index]!;
    return [x + dx * (1 - glide), y + dy * (1 - glide), scale * (ds + (1 - ds) * glide)];
  });
  return { turn, poses };
}

const ORDERS = [
  [0, 1, 2],
  [0, 2, 1],
  [1, 0, 2],
  [1, 2, 0],
  [2, 0, 1],
  [2, 1, 0],
] as const;

/**
 * Where a new orb picks up. Its formation starts at the turn the last one reached: one that
 * turns carries on from there, a still one settles to the nearest way up it looks the same,
 * tipping over as it goes. Each dot springs from the last orb's nearest dot.
 */
function startOrb(scope: string, mode: ActivityOrbMode, now: number): ShownOrb {
  const dance = DANCES[mode];
  const starts = DANCE_META[mode].starts;
  const last = lastShown.get(scope);
  if (!last || (last.endedAt !== null && now - last.endedAt > HANDOFF_MS)) {
    return {
      mode,
      shownAt: now,
      endedAt: null,
      rest: 0,
      settleFrom: 0,
      glides: [
        [-starts[0][0], -starts[0][1], 0],
        [-starts[1][0], -starts[1][1], 0],
        [-starts[2][0], -starts[2][1], 0],
      ],
    };
  }
  const { turn, poses } = orbAt(last, last.endedAt ?? now);
  let rest = wrap(turn, 360);
  let settleFrom = 0;
  if (dance.turnMs === null) {
    const step = 360 / dance.symmetry;
    const target = Math.round(turn / step) * step;
    rest = wrap(target, 360);
    settleFrom = turn - target;
  }
  let best: (typeof ORDERS)[number] = ORDERS[0];
  let bestCost = Infinity;
  for (const order of ORDERS) {
    const [o0, o1, o2] = order;
    const [x0, y0] = poses[o0]!;
    const [x1, y1] = poses[o1]!;
    const [x2, y2] = poses[o2]!;
    const cost =
      (x0 - starts[0][0]) ** 2 +
      (y0 - starts[0][1]) ** 2 +
      (x1 - starts[1][0]) ** 2 +
      (y1 - starts[1][1]) ** 2 +
      (x2 - starts[2][0]) ** 2 +
      (y2 - starts[2][1]) ** 2;
    if (cost < bestCost) {
      best = order;
      bestCost = cost;
    }
  }
  const glide = (index: 0 | 1 | 2): Glide => {
    const [x, y, scale] = poses[best[index]]!;
    const [sx, sy, sScale] = starts[index];
    return [x - sx, y - sy, scale / sScale];
  };
  return {
    mode,
    shownAt: now,
    endedAt: null,
    rest,
    settleFrom,
    glides: [glide(0), glide(1), glide(2)],
  };
}

function px(value: number) {
  return `${Math.round(value * 100) / 100}px`;
}

function swingStyle(dance: Dance, swing: Swing): CSSProperties {
  return {
    "--dot-ax": px(swing.from[0]),
    "--dot-ay": px(swing.from[1]),
    "--dot-as": String(swing.from[2]),
    "--dot-bx": px(swing.to[0]),
    "--dot-by": px(swing.to[1]),
    "--dot-bs": String(swing.to[2]),
    "--dot-delay": `${-Math.round(swingOffset(swing) * 2 * dance.swingMs)}ms`,
  } as CSSProperties;
}

interface DanceMeta {
  readonly turning: "true" | undefined;
  readonly containerStyle: CSSProperties;
  readonly dotStyles: readonly [CSSProperties, CSSProperties, CSSProperties];
  readonly starts: readonly [Pose, Pose, Pose];
}

// Precomputed once per mode so mounts and re-renders allocate no style objects or bezier solves.
const DANCE_META = Object.fromEntries(
  (Object.entries(DANCES) as Array<[ActivityOrbMode, Dance]>).map(([mode, dance]) => [
    mode,
    {
      turning: dance.turnMs === null ? undefined : "true",
      containerStyle: {
        "--orb-swing-ms": `${dance.swingMs}ms`,
        "--orb-swing-ease": `cubic-bezier(${dance.swingEase.join(", ")})`,
        ...(dance.turnMs === null
          ? {}
          : {
              "--orb-turn-ms": `${Math.abs(dance.turnMs)}ms`,
              "--orb-turn": dance.turnMs < 0 ? "-360deg" : "360deg",
            }),
      } as CSSProperties,
      dotStyles: [
        swingStyle(dance, dance.dots[0]),
        swingStyle(dance, dance.dots[1]),
        swingStyle(dance, dance.dots[2]),
      ] as const,
      starts: [
        swingPose(dance, dance.dots[0], 0),
        swingPose(dance, dance.dots[1], 0),
        swingPose(dance, dance.dots[2], 0),
      ] as const,
    } satisfies DanceMeta,
  ]),
) as Record<ActivityOrbMode, DanceMeta>;

/**
 * The live row's icon while a model works, or while context is compacted. The dances run on the
 * compositor and pause wherever the row's `--visible-animation-state` pauses them. Give each
 * mode its own key, so a change of mode hands off like the next row does.
 */
export const ActivityOrb = memo(function ActivityOrb({
  mode,
  scope,
}: {
  mode: ActivityOrbMode;
  /** The timeline this orb belongs to, from `activityOrbScope`. */
  scope: string;
}) {
  const meta = DANCE_META[mode];
  return (
    <span
      aria-hidden="true"
      className="activity-orb"
      data-orb-mode={mode}
      data-orb-turning={meta.turning}
      style={meta.containerStyle}
      // Closes over only mode and scope, so the compiler keeps one callback until they change: a
      // new one would rerun it on every render, handing the orb off to itself and skipping ahead.
      ref={(element) => {
        if (!element) return;
        // Set before the orb's first style, so its dots start where the last orb's were.
        const shown = startOrb(scope, mode, performance.now());
        element.style.setProperty("--orb-rest", `${shown.rest}deg`);
        if (shown.settleFrom !== 0) {
          element.style.setProperty("--orb-settle-from", `${shown.settleFrom}deg`);
          element.dataset.orbSettling = "true";
        } else {
          delete element.dataset.orbSettling;
        }
        const dots = element.firstElementChild?.children;
        if (dots) {
          for (let index = 0; index < 3; index += 1) {
            const dot = dots[index] as HTMLElement | undefined;
            if (!dot) continue;
            const [dx, dy, scale] = shown.glides[index]!;
            dot.style.setProperty("--dot-gx", px(dx));
            dot.style.setProperty("--dot-gy", px(dy));
            dot.style.setProperty("--dot-gs", String(Math.round(scale * 1000) / 1000));
          }
        }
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
      <span className="activity-orb-turn">
        <span className="activity-orb-glide">
          <span className="activity-orb-swing" style={meta.dotStyles[0]}>
            <span className="activity-orb-dot" />
          </span>
        </span>
        <span className="activity-orb-glide">
          <span className="activity-orb-swing" style={meta.dotStyles[1]}>
            <span className="activity-orb-dot" />
          </span>
        </span>
        <span className="activity-orb-glide">
          <span className="activity-orb-swing" style={meta.dotStyles[2]}>
            <span className="activity-orb-dot" />
          </span>
        </span>
      </span>
    </span>
  );
});
