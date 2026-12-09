import type { Analysis } from "../audio/analyze";

/** Beats a photo is held for, or "auto" to follow the song's energy. */
export type Pace = "auto" | 0.5 | 1 | 2 | 4 | 8;

export type Segment = {
  /** Position in the montage: 0 for the first photo shown, 1 for the next... */
  n: number;
  start: number;
  end: number;
  /** Index into the photo list. Photos come round again when the montage outlasts them. */
  photo: number;
  /** True when this cut lands on the first beat of a bar. */
  down: boolean;
};

export type Plan = {
  t0: number;
  t1: number;
  segs: Segment[];
  beats: number[];
};

const mod = (a: number, n: number) => ((a % n) + n) % n;

/** How many beats a photo holds in the bar that beat `i` belongs to. */
function holdAt(an: Analysis, i: number, pace: Pace): number {
  let hold: number;
  if (pace === "auto") {
    const bar = i - mod(i - an.down, 4);
    let e = 0;
    let n = 0;
    for (let k = bar; k < bar + 4; k++) {
      if (an.energy[k] !== undefined) {
        e += an.energy[k];
        n++;
      }
    }
    e = n ? e / n : 0.5;
    hold = e < 0.34 ? 4 : e < 0.7 ? 2 : 1;
    // Very fast songs would strobe; very slow ones would drag.
    if (an.period < 0.4) hold *= 2;
    else if (an.period > 0.8) hold /= 2;
  } else {
    hold = pace;
  }
  return hold;
}

/** The times at which the picture changes, from the song's beats and the chosen pace. */
export function cutTimes(an: Analysis, pace: Pace): { t: number; down: boolean }[] {
  const cuts: { t: number; down: boolean }[] = [];
  an.beats.forEach((t, i) => {
    const pos = i - an.down;
    const hold = holdAt(an, i, pace);
    const whole = Math.max(1, hold);
    if (mod(pos, whole) === 0) cuts.push({ t, down: mod(pos, 4) === 0 });
    if (hold < 1) {
      const next = an.beats[i + 1] ?? t + an.period;
      cuts.push({ t: (t + next) / 2, down: false });
    }
  });
  return cuts;
}

export function buildPlan(an: Analysis, t0: number, t1: number, pace: Pace, photoCount: number): Plan {
  const count = Math.max(1, photoCount);
  const inside = cutTimes(an, pace).filter((c) => c.t > t0 + 0.2 && c.t < t1 - 0.2);
  // A montage rarely starts exactly on a cut. If the opening photo would be gone much
  // sooner than the one after it, let it hold until the second cut instead.
  if (inside.length > 1 && inside[0].t - t0 < 0.6 * (inside[1].t - inside[0].t)) inside.shift();
  const marks = [{ t: t0, down: true }, ...inside];
  const segs: Segment[] = marks.map((m, n) => ({
    n,
    start: m.t,
    end: marks[n + 1]?.t ?? t1,
    photo: n % count,
    down: m.down,
  }));
  const a = an.beats.findIndex((b) => b >= t0 - 0.001);
  const beats = a < 0 ? [] : an.beats.slice(a).filter((b) => b < t1);
  return { t0, t1, segs, beats };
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
  if (pace === "auto") return "Cuts follow the song's energy";
  if (pace === 0.5) return "Two photos every beat";
  if (pace === 1) return "A photo every beat";
  return `A photo every ${pace} beats`;
}
