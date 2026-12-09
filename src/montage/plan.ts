import type { Analysis, Hit } from "../audio/analyze";

/** When the photo changes: on the hits in the music, or at a steady pace that ignores them. */
export type Pace = "beat" | "free";

/** Seconds each photo is held when the pace is free. */
export const FREE_HOLD = 1;
/** Two cuts are never closer than this: about six photos a second. Just under a fifth of a
 *  second, so quick notes at 150 beats a minute (0.2 s apart) are not lost to rounding. */
const MIN_GAP = 0.17;
/** Inside a fast run (a roll, a pulsing bass) they may come closer: about eight a second. */
const RUN_GAP = 0.12;

export type Segment = {
  /** Position in the montage: 0 for the first photo shown, 1 for the next... */
  n: number;
  start: number;
  end: number;
  /** Index into the photo list. Photos come round again when the montage outlasts them. */
  photo: number;
  /** True when this cut lands on one of the song's hardest hits. */
  down: boolean;
  /** True when nothing hits here: the photo fades in instead of cutting. */
  soft: boolean;
};

export type Plan = {
  t0: number;
  t1: number;
  segs: Segment[];
  /** The hits the picture reacts to, inside the montage. Empty when the pace is free. */
  hits: Hit[];
};

type Cut = { t: number; down: boolean; soft: boolean };

const beatCutsOf = new WeakMap<Analysis, Cut[]>();

/**
 * Where the picture changes when it follows the music: on every hit that can be heard.
 * Where a passage has no hits (an intro, a held bass note), the photos still move on,
 * gently and slower, on the song's underlying beat.
 */
function beatCuts(an: Analysis): Cut[] {
  const known = beatCutsOf.get(an);
  if (known) return known;

  // Hardest hits first, so a hit is never dropped in favour of a weaker one beside it. A hit on
  // the beat outranks a slightly harder one just before it: the pickup leads in, the beat lands.
  const onBeat = (t: number) => {
    let lo = 0;
    let hi = an.beats.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (an.beats[mid] < t) lo = mid + 1;
      else hi = mid;
    }
    return Math.min(Math.abs(an.beats[lo] - t), Math.abs((an.beats[lo - 1] ?? -9) - t)) <= 0.05;
  };
  const weight = new Map(an.hits.map((h) => [h, h.s * (onBeat(h.t) ? 1.5 : 1)]));
  const kept: Hit[] = [];
  for (const h of [...an.hits].sort((x, y) => weight.get(y)! - weight.get(x)! || x.t - y.t)) {
    // A lone quick double is a stumble; only a run of fast strokes is allowed to go that fast.
    if (!kept.some((k) => Math.abs(k.t - h.t) < (k.fast && h.fast ? RUN_GAP : MIN_GAP))) kept.push(h);
  }
  kept.sort((x, y) => x.t - y.t);

  const hold = (an.period < 0.4 ? 4 : an.period > 0.8 ? 1 : 2) * an.period;
  const cuts: Cut[] = [];
  let last = 0;
  let bi = 0;
  const fill = (to: number) => {
    for (; bi < an.beats.length && an.beats[bi] < to; bi++) {
      const t = an.beats[bi];
      if (t - last >= hold * 0.9 && to - t >= hold * 0.6) {
        cuts.push({ t, down: false, soft: true });
        last = t;
      }
    }
  };
  for (const h of kept) {
    fill(h.t);
    cuts.push({ t: h.t, down: h.s >= 0.75, soft: false });
    last = h.t;
  }
  fill(an.duration);
  beatCutsOf.set(an, cuts);
  return cuts;
}

export function buildPlan(an: Analysis, t0: number, t1: number, pace: Pace, photoCount: number): Plan {
  const count = Math.max(1, photoCount);
  let inside: Cut[];
  if (pace === "free") {
    inside = [];
    for (let t = t0 + FREE_HOLD; t < t1 - FREE_HOLD / 2; t += FREE_HOLD) inside.push({ t, down: false, soft: true });
  } else {
    inside = beatCuts(an).filter((c) => c.t > t0 + MIN_GAP && c.t < t1 - 0.2);
  }
  const marks: Cut[] = [{ t: t0, down: true, soft: false }, ...inside];
  const segs: Segment[] = marks.map((m, n) => ({
    n,
    start: m.t,
    end: marks[n + 1]?.t ?? t1,
    photo: n % count,
    down: m.down,
    soft: m.soft,
  }));
  const hits = pace === "free" ? [] : an.hits.filter((h) => h.t >= t0 - 0.001 && h.t < t1);
  return { t0, t1, segs, hits };
}

/** How long the montage runs. */
export type Length =
  /** Exactly long enough for every photo to appear once. Follows the photos and the pace. */
  | { kind: "fit" }
  /** A set number of seconds, for places with a limit. */
  | { kind: "secs"; secs: number }
  | { kind: "all" }
  /** Wherever the end was dragged to. */
  | { kind: "custom"; end: number };

/** The shortest a montage may be: a bar of music. */
export const minLength = (an: Analysis) => Math.min(an.duration, Math.max(2, an.period * 4));

/** The part of the song the montage uses, from where it starts and how long it should run. */
export function resolveRange(an: Analysis, pace: Pace, photoCount: number, start: number, length: Length): [number, number] {
  if (length.kind === "all") return [0, an.duration];
  const min = minLength(an);
  const t0 = Math.min(Math.max(0, start), Math.max(0, an.duration - min));
  let end: number;
  if (length.kind === "custom") {
    end = length.end;
  } else if (length.kind === "secs") {
    const target = t0 + length.secs;
    // End on the last beat inside the limit, so the video never runs over it.
    end = target >= an.duration - 0.2 ? an.duration : (an.beats.filter((b) => b <= target + 0.02).pop() ?? target);
  } else {
    // The moment the photo after the last one would have come on.
    const segs = buildPlan(an, t0, an.duration, pace, photoCount).segs;
    end = segs.length > photoCount ? segs[photoCount].start : an.duration;
  }
  return [t0, Math.min(an.duration, Math.max(end, t0 + min))];
}

/** How many photos the whole song has room for at this pace. */
export function roomFor(an: Analysis, pace: Pace): number {
  return buildPlan(an, 0, an.duration, pace, 1).segs.length;
}

export function segmentAt(plan: Plan, t: number): Segment {
  const s = plan.segs;
  let lo = 0;
  let hi = s.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (s[mid].start <= t) lo = mid;
    else hi = mid - 1;
  }
  return s[lo];
}

export function paceLabel(pace: Pace): string {
  return pace === "free" ? "A photo a second, whatever the music does" : "Photos change on the hits in the music";
}
