/*
 * Finds the beat of a song from its samples alone. No service, no model: the classic
 * recipe of onset strength -> tempo by autocorrelation -> beat times by dynamic
 * programming (Ellis, "Beat Tracking by Dynamic Programming", 2007).
 */

export type Analysis = {
  duration: number;
  bpm: number;
  /** Seconds between beats. */
  period: number;
  /** Beat times in seconds, covering the whole song. */
  beats: number[];
  /** beats[i] opens a bar when (i - down) % 4 === 0. */
  down: number;
  /** How loud the song is around each beat, 0 (its quietest) to 1 (its loudest). */
  energy: number[];
  /**
   * The hits you can hear: a drum, a drop, a stab. `s` is how hard, 0 to 1. The beats above
   * are a steady grid that carries on through quiet passages; these are only where something lands.
   */
  hits: Hit[];
  /** Loudness over time, 0..1, for drawing the waveform. */
  rms: Float32Array;
  /** Entries of `rms` per second. */
  rmsRate: number;
};

export type Hit = {
  t: number;
  /** How hard it lands, 0 to 1. */
  s: number;
  /** True for a stroke in a fast run (more than about five a second): a roll, a pulsing bass. */
  fast?: boolean;
};

const N = 1024;
const HOP = 256;
const BANDS = 36;

function fft(re: Float32Array, im: Float32Array, cos: Float32Array, sin: Float32Array, rev: Uint32Array) {
  const n = re.length;
  for (let i = 0; i < n; i++) {
    const j = rev[i];
    if (j > i) {
      const t = re[i];
      re[i] = re[j];
      re[j] = t;
    }
  }
  im.fill(0);
  for (let size = 2; size <= n; size <<= 1) {
    const half = size >> 1;
    const step = n / size;
    for (let i = 0; i < n; i += size) {
      for (let j = 0, k = 0; j < half; j++, k += step) {
        const a = i + j;
        const b = a + half;
        const tr = re[b] * cos[k] + im[b] * sin[k];
        const ti = im[b] * cos[k] - re[b] * sin[k];
        re[b] = re[a] - tr;
        im[b] = im[a] - ti;
        re[a] += tr;
        im[a] += ti;
      }
    }
  }
}

function percentile(values: ArrayLike<number>, p: number) {
  const sorted = Array.from(values).sort((a, b) => a - b);
  if (!sorted.length) return 0;
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.round(p * (sorted.length - 1))))];
}

export function analyzeMono(input: Float32Array, sampleRate: number): Analysis {
  const duration = input.length / sampleRate;

  // Halve the rate until it is near 22 kHz: beats live far below that, and it is 2-4x less work.
  let dec = 1;
  while (sampleRate / (dec * 2) >= 21000) dec *= 2;
  const fs = sampleRate / dec;
  const len = Math.floor(input.length / dec);
  const x = dec === 1 ? input : new Float32Array(len);
  if (dec > 1) {
    for (let i = 0; i < len; i++) {
      let s = 0;
      for (let k = 0; k < dec; k++) s += input[i * dec + k];
      x[i] = s / dec;
    }
  }

  const frames = Math.max(1, Math.floor((len - N) / HOP) + 1);
  const hopT = HOP / fs;
  const frameTime = (f: number) => (f * HOP + N / 2) / fs;

  // FFT tables
  const bits = Math.log2(N);
  const rev = new Uint32Array(N);
  for (let i = 0; i < N; i++) {
    let r = 0;
    for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b);
    rev[i] = r;
  }
  const cos = new Float32Array(N / 2);
  const sin = new Float32Array(N / 2);
  const hann = new Float32Array(N);
  for (let i = 0; i < N / 2; i++) {
    cos[i] = Math.cos((2 * Math.PI * i) / N);
    sin[i] = Math.sin((2 * Math.PI * i) / N);
  }
  for (let i = 0; i < N; i++) hann[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (N - 1));

  // Log-spaced bands from 40 Hz up
  const edges = new Int32Array(BANDS + 1);
  const fLo = 40;
  const fHi = fs / 2;
  for (let b = 0; b <= BANDS; b++) {
    const f = fLo * Math.pow(fHi / fLo, b / BANDS);
    edges[b] = Math.min(N / 2, Math.max(1, Math.round((f / fs) * N)));
  }
  for (let b = 1; b <= BANDS; b++) if (edges[b] <= edges[b - 1]) edges[b] = Math.min(N / 2, edges[b - 1] + 1);
  let lowBands = 0;
  while (lowBands < BANDS && (edges[lowBands + 1] * fs) / N < 180) lowBands++;
  lowBands = Math.max(2, lowBands);

  const re = new Float32Array(N);
  const im = new Float32Array(N);
  const prev = new Float32Array(BANDS);
  const flux = new Float32Array(frames);
  const low = new Float32Array(frames);
  const rms = new Float32Array(frames);
  // The part of the spectrum where chords live (about 90 Hz to 2 kHz), kept per frame to hear them change.
  const toneLo = Math.max(1, Math.round((90 / fs) * N));
  const toneN = Math.min(N / 2, Math.round((2000 / fs) * N)) - toneLo;
  const tone = new Float32Array(frames * toneN);
  // How much sound there is in four broad ranges (bass, low mids, mids, highs), per frame.
  // A hit is sound arriving: these say how much, in terms close to what is heard.
  const wideEdge = [1, ...[150, 600, 3000].map((hz) => Math.min(N / 2, Math.max(2, Math.round((hz / fs) * N)))), N / 2];
  const wide = new Float32Array(frames * 4);

  for (let f = 0; f < frames; f++) {
    const o = f * HOP;
    let sq = 0;
    for (let i = 0; i < N; i++) {
      const v = x[o + i] || 0;
      sq += v * v;
      re[i] = v * hann[i];
    }
    rms[f] = Math.sqrt(sq / N);
    fft(re, im, cos, sin, rev);
    for (let k = 0; k < toneN; k++) tone[f * toneN + k] = Math.hypot(re[toneLo + k], im[toneLo + k]);
    for (let w = 0; w < 4; w++) {
      let e = 0;
      for (let k = wideEdge[w]; k < wideEdge[w + 1]; k++) e += re[k] * re[k] + im[k] * im[k];
      wide[f * 4 + w] = Math.sqrt(e);
    }
    let total = 0;
    let lo = 0;
    for (let b = 0; b < BANDS; b++) {
      let e = 0;
      for (let k = edges[b]; k < edges[b + 1]; k++) e += Math.hypot(re[k], im[k]);
      const v = Math.log1p((100 * e) / (N / 4));
      const d = v - prev[b];
      prev[b] = v;
      if (f > 0 && d > 0) {
        total += d;
        if (b < lowBands) lo += d;
      }
    }
    flux[f] = total;
    low[f] = lo;
  }

  // Onset strength: what stands out against the last half second or so, in units of its own spread.
  const env = new Float32Array(frames);
  {
    const w = Math.max(1, Math.round(0.4 / hopT));
    let sum = 0;
    for (let i = 0; i < Math.min(frames, w); i++) sum += flux[i];
    let a = 0;
    let b = Math.min(frames, w);
    for (let i = 0; i < frames; i++) {
      while (b < Math.min(frames, i + w + 1)) sum += flux[b++];
      while (a < i - w) sum -= flux[a++];
      env[i] = Math.max(0, flux[i] - sum / (b - a));
    }
    let m = 0;
    for (let i = 0; i < frames; i++) m += env[i] * env[i];
    const sd = Math.sqrt(m / frames) || 1;
    for (let i = 0; i < frames; i++) env[i] /= sd;
  }

  // Tempo: the lag at which the onsets best line up with themselves, and with 2, 3 and 4 beats on.
  const lagMin = Math.max(2, Math.floor(60 / 210 / hopT));
  const lagMax = Math.ceil(60 / 55 / hopT);
  const acLen = Math.min(frames - 1, lagMax * 4 + 2);
  const ac = new Float32Array(Math.max(acLen + 1, 1));
  for (let lag = 1; lag <= acLen; lag++) {
    let s = 0;
    const n = frames - lag;
    for (let i = 0; i < n; i++) s += env[i] * env[i + lag];
    ac[lag] = n > 0 ? s / n : 0;
  }
  let bestLag = Math.round(0.5 / hopT);
  let bestScore = -Infinity;
  for (let lag = lagMin; lag <= lagMax; lag++) {
    let comb = 0;
    let terms = 0;
    for (let k = 1; k <= 4; k++) {
      const at = lag * k;
      if (at > acLen) break;
      // A beat a frame early or late still counts.
      comb += Math.max(ac[at - 1] ?? 0, ac[at], ac[at + 1] ?? 0);
      terms++;
    }
    if (!terms) continue;
    const bpm = 60 / (lag * hopT);
    const prior = Math.exp(-0.5 * Math.pow(Math.log2(bpm / 120) / 0.9, 2));
    const score = (comb / terms) * prior;
    if (score > bestScore) {
      bestScore = score;
      bestLag = lag;
    }
  }
  // Sharpen the lag to a fraction of a frame.
  let period = bestLag;
  if (bestLag > 1 && bestLag < acLen) {
    const a = ac[bestLag - 1];
    const b = ac[bestLag];
    const c = ac[bestLag + 1];
    const denom = a - 2 * b + c;
    if (denom < 0) period = bestLag + Math.max(-0.5, Math.min(0.5, (0.5 * (a - c)) / denom));
  }

  // Beat tracking: the chain of frames that scores highest for landing on onsets while keeping the period.
  const local = new Float32Array(frames);
  {
    const sigma = Math.max(1, period / 32);
    const r = Math.ceil(sigma * 3);
    const g = new Float32Array(2 * r + 1);
    for (let i = -r; i <= r; i++) g[i + r] = Math.exp(-0.5 * (i / sigma) * (i / sigma));
    for (let i = 0; i < frames; i++) {
      let s = 0;
      for (let k = -r; k <= r; k++) {
        const j = i + k;
        if (j >= 0 && j < frames) s += env[j] * g[k + r];
      }
      local[i] = s;
    }
  }
  let localMax = 0;
  for (let i = 0; i < frames; i++) if (local[i] > localMax) localMax = local[i];

  const tight = 100;
  const far = Math.round(period * 2);
  const near = Math.max(1, Math.round(period / 2));
  const penalty = new Float32Array(far + 1);
  for (let d = near; d <= far; d++) penalty[d] = -tight * Math.pow(Math.log(d / period), 2);
  const cum = new Float32Array(frames);
  const back = new Int32Array(frames).fill(-1);
  let first = true;
  for (let i = 0; i < frames; i++) {
    let best = -Infinity;
    let bj = -1;
    for (let d = near; d <= far; d++) {
      const j = i - d;
      if (j < 0) break;
      const s = cum[j] + penalty[d];
      if (s > best) {
        best = s;
        bj = j;
      }
    }
    if (bj < 0) {
      cum[i] = local[i];
      continue;
    }
    cum[i] = local[i] + best;
    if (first && local[i] < 0.01 * localMax) back[i] = -1;
    else {
      back[i] = bj;
      first = false;
    }
  }
  // Last beat: the last local peak of the running score that is not a straggler.
  const peaks: number[] = [];
  for (let i = 1; i < frames - 1; i++) if (cum[i] > cum[i - 1] && cum[i] >= cum[i + 1]) peaks.push(i);
  let tail = frames - 1;
  if (peaks.length) {
    const med = percentile(
      peaks.map((i) => cum[i]),
      0.5,
    );
    for (let k = peaks.length - 1; k >= 0; k--) {
      if (cum[peaks[k]] >= 0.5 * med) {
        tail = peaks[k];
        break;
      }
    }
  }
  const chain: number[] = [];
  for (let i = tail; i >= 0; i = back[i]) chain.push(i);
  chain.reverse();

  // Carry the grid through the silence before the first beat and after the last.
  const periodT = period * hopT;
  let beats = chain.map(frameTime);
  if (!beats.length) beats = [0];
  while (beats[0] - periodT >= -0.02) beats.unshift(Math.max(0, beats[0] - periodT));
  while (beats[beats.length - 1] + periodT < duration) beats.push(beats[beats.length - 1] + periodT);

  // Which beat opens the bar. Two clues, both true of most music: the chord changes
  // there, and the bass hits hardest there. (A snare on 2 and 4 is loud but changes neither.)
  const frameOf = (t: number) => Math.min(frames - 1, Math.max(0, Math.round((t * fs - N / 2) / HOP)));
  const bass = [0, 0, 0, 0];
  const change = [0, 0, 0, 0];
  let before: Float32Array | null = null;
  beats.forEach((t, i) => {
    const f = frameOf(t);
    let m = 0;
    for (let k = -2; k <= 2; k++) {
      const j = f + k;
      if (j >= 0 && j < frames) m = Math.max(m, low[j]);
    }
    bass[i % 4] += m;

    // The sound the beat settles into, once its attack has passed.
    const next = frameOf(beats[i + 1] ?? t + periodT);
    const a = Math.min(frames - 1, f + Math.round((next - f) * 0.3));
    const b = Math.max(a + 1, f + Math.round((next - f) * 0.9));
    const held = new Float32Array(toneN);
    for (let j = a; j < b && j < frames; j++) for (let k = 0; k < toneN; k++) held[k] += tone[j * toneN + k];
    if (before) {
      let dot = 0;
      let na = 0;
      let nb = 0;
      for (let k = 0; k < toneN; k++) {
        dot += held[k] * before[k];
        na += held[k] * held[k];
        nb += before[k] * before[k];
      }
      if (na > 0 && nb > 0) change[i % 4] += 1 - dot / Math.sqrt(na * nb);
    }
    before = held;
  });
  const mean = (v: number[]) => v.reduce((s, x) => s + x, 0) / v.length || 1;
  const bassMean = mean(bass);
  const changeMean = mean(change);
  const weight = bass.map((v, o) => v / bassMean + (1.5 * change[o]) / changeMean);
  const down = weight.indexOf(Math.max(...weight));

  // The hits: where sound arrives, and enough of it to be felt as a beat.
  //
  // Every sharp change in the sound is a candidate. Each is measured by how much sound
  // arrives with it, so a drum outweighs a hi-hat and a singer's vibrato counts for nothing,
  // and judged against the solid hits around it, so a soft verse keeps its own beat.
  // Then: the strong ones count, wherever they fall. A softer one counts only when it is part
  // of the beat's own pattern: the same stroke is there again a beat earlier and a beat later
  // (the off-beat kick that answers the snare, every stroke of a double-time passage). A light
  // note, on the beat or off it, is melody and is left alone.
  const hits: Hit[] = [];
  {
    type Peak = { f: number; t: number; v: number; rel: number };
    const reach = Math.max(2, Math.round(0.05 / hopT));
    const found: Peak[] = [];
    for (let f = 1; f < frames - 1; f++) {
      const v = flux[f];
      if (v <= 0) continue;
      let top = true;
      for (let k = Math.max(0, f - reach); k <= Math.min(frames - 1, f + reach) && top; k++) {
        if (flux[k] > v || (flux[k] === v && k < f)) top = false;
      }
      if (!top) continue;
      let arrived = 0;
      for (let w = 0; w < 4; w++) {
        let before = 0;
        let n = 0;
        for (let k = Math.max(0, f - 5); k <= f - 3; k++) {
          before += wide[k * 4 + w];
          n++;
        }
        before = n ? before / n : 0;
        let after = 0;
        for (let k = f + 1; k <= Math.min(frames - 1, f + 4); k++) after = Math.max(after, wide[k * 4 + w]);
        arrived += Math.max(0, after - before);
      }
      found.push({ f, t: frameTime(f), v: arrived, rel: 0 });
    }

    // What a solid hit measures: one of the strongest, but not a one-off. Song-wide, then near each candidate.
    const solidOf = (values: number[], seconds: number) => {
      if (!values.length) return 0;
      values.sort((x, y) => y - x);
      return values[Math.min(values.length - 1, Math.max(0, Math.round(seconds / periodT / 4) - 1))];
    };
    const songSolid = solidOf(
      found.map((h) => h.v),
      duration,
    ) || 1;
    const NEAR = 2.5;
    let lo = 0;
    let hi = 0;
    for (const h of found) {
      while (found[lo].t < h.t - NEAR) lo++;
      while (hi < found.length && found[hi].t <= h.t + NEAR) hi++;
      const from = Math.max(0, h.t - NEAR);
      const to = Math.min(duration, h.t + NEAR);
      const local = solidOf(
        found.slice(lo, hi).map((x) => x.v),
        to - from,
      );
      h.rel = h.v / Math.max(local, 0.4 * songSolid);
    }

    const cand = found.filter((h) => h.rel >= 0.15);
    const alike = (x: Peak, y: Peak) => x.rel >= 0.45 * y.rel && y.rel >= 0.45 * x.rel;
    // Is there a candidate of similar weight at time t, give or take?
    const stroke = (t: number, give: number, like: Peak, least = 0) => {
      let l = 0;
      let r = cand.length;
      while (l < r) {
        const m = (l + r) >> 1;
        if (cand[m].t < t - give) l = m + 1;
        else r = m;
      }
      for (; l < cand.length && cand[l].t <= t + give; l++) if (cand[l].rel >= least && alike(cand[l], like)) return true;
      return false;
    };
    // The spacing of the tightest even run h belongs to, or 0 if it stands alone.
    const pulseOf = (h: Peak, i: number) => {
      let tightest = 0;
      for (const dir of [-1, 1]) {
        for (let k = i + dir; k >= 0 && k < cand.length; k += dir) {
          const d = cand[k].t - h.t;
          if (Math.abs(d) > 1.2 || (tightest && Math.abs(d) >= tightest)) break;
          if (Math.abs(d) < 0.06 || !alike(cand[k], h)) continue;
          const give = Math.max(0.02, 0.06 * Math.abs(d));
          // Three evenly spaced: h in the middle, or h at one end.
          if (stroke(h.t - d, give, h) || stroke(h.t + 2 * d, give, h)) {
            tightest = Math.abs(d);
            break;
          }
        }
      }
      return tightest;
    };
    // Where the same place falls `by` beats away: as far into that beat as t is into its own.
    const samePlace = (t: number, by: number) => {
      let i = 0;
      let j = beats.length - 1;
      while (i < j) {
        const m = (i + j + 1) >> 1;
        if (beats[m] <= t) i = m;
        else j = m - 1;
      }
      const into = (t - beats[i]) / ((beats[i + 1] ?? beats[i] + periodT) - beats[i]);
      const k = i + by;
      if (k < 0 || k >= beats.length) return -1;
      return beats[k] + into * ((beats[k + 1] ?? beats[k] + periodT) - beats[k]);
    };
    const there = (h: Peak, by: number, least: number) => {
      const t = samePlace(h.t, by);
      return t >= 0 && stroke(t, 0.03, h, least);
    };
    // Part of the pattern: there `n` beats either side, or twice running before or after.
    const every = (h: Peak, n: number, least: number) =>
      (there(h, -n, least) && there(h, n, least)) ||
      (there(h, n, least) && there(h, 2 * n, least)) ||
      (there(h, -n, least) && there(h, -2 * n, least));
    // Light strokes must come every beat. A heavy one may come once every two or four, as the
    // kick that answers the snare does, if it is as heavy each time.
    const recurs = (h: Peak) => every(h, 1, 0.3) || (h.rel >= 0.5 && (every(h, 2, 0.5) || every(h, 4, 0.5)));
    cand.forEach((h, i) => {
      // A strong hit always counts.
      const strong = h.rel >= 0.7;
      const pulse = h.rel >= 0.3 ? pulseOf(h, i) : 0;
      const fast = pulse > 0 && pulse < 0.22;
      // A softer one counts only when it keeps the rhythm going: a stroke of a fast run, or one
      // with some weight of its own (against its neighbours and against the song) that comes
      // round again with the beat. Notes in a passage with no beat of its own do not.
      const keeps = !strong && (fast || (h.rel >= 0.4 && h.v >= 0.28 * songSolid)) && recurs(h);
      if (!strong && !keeps) return;
      hits.push({ t: h.t, s: Math.min(1, h.rel), fast });
    });
  }

  // Loudness around each beat, in decibels, stretched between the song's own quiet and loud.
  const dB = beats.map((t, i) => {
    const a = frameOf(t);
    const b = Math.max(a + 1, frameOf(beats[i + 1] ?? t + periodT));
    let s = 0;
    for (let j = a; j < b && j < frames; j++) s += rms[j] * rms[j];
    return 10 * Math.log10(s / (b - a) + 1e-9);
  });
  const smooth = dB.map((_, i) => {
    let s = 0;
    let n = 0;
    for (let k = -2; k <= 2; k++) {
      if (dB[i + k] !== undefined) {
        s += dB[i + k];
        n++;
      }
    }
    return s / n;
  });
  const p5 = percentile(smooth, 0.05);
  const p95 = percentile(smooth, 0.95);
  const span = Math.max(6, p95 - p5);
  const energy = smooth.map((v) => Math.min(1, Math.max(0, (v - (p95 - span)) / span)));

  let peak = 0;
  for (let i = 0; i < frames; i++) if (rms[i] > peak) peak = rms[i];
  if (peak > 0) for (let i = 0; i < frames; i++) rms[i] /= peak;

  return { duration, bpm: 60 / periodT, period: periodT, beats, down, energy, hits, rms, rmsRate: 1 / hopT };
}

/** A made-up song for the empty screen, so the app can show what it does before anything is dropped. */
export function demoAnalysis(): Analysis {
  const bpm = 104;
  const period = 60 / bpm;
  const count = 32;
  const duration = count * period;
  const beats = Array.from({ length: count }, (_, i) => i * period);
  const energy = beats.map((_, i) => (i < 8 ? 0.2 : i < 16 ? 0.55 : i < 28 ? 0.9 : 0.5));
  const rmsRate = 90;
  const rms = new Float32Array(Math.ceil(duration * rmsRate));
  for (let i = 0; i < rms.length; i++) {
    const t = i / rmsRate;
    const b = Math.floor(t / period);
    const into = t - b * period;
    const hit = Math.exp(-into / 0.12) * (b % 4 === 0 ? 1 : 0.7);
    const off = Math.exp(-Math.abs(into - period / 2) / 0.05) * 0.35;
    const bed = 0.16 + 0.1 * Math.sin(t * 2.1) * Math.sin(t * 0.7);
    rms[i] = Math.min(1, (bed + hit * 0.75 + off) * (0.45 + 0.55 * energy[Math.min(count - 1, b)]));
  }
  const hits = beats.map((t, i) => ({ t, s: i % 4 === 0 ? 1 : 0.4 + 0.5 * energy[i] }));
  return { duration, bpm, period, beats, down: 0, energy, hits, rms, rmsRate };
}
