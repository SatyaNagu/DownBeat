// Test music with known answers, in several styles. Each returns the samples and the
// times a person would call "the beat" (drums that should move the picture), plus the
// sounds that should not (vocals, hats). Where some beats are plainly heavier than others,
// `main` lists the heavy ones: those must be caught, the light ones may be left to a fade. Used by dev/check-beats.mjs; never part of the app.

export const SR = 44100;

function rng(seed) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647) * 2 - 1;
}

function kit(n, seed = 7) {
  const L = new Float32Array(n);
  const rnd = rng(seed);
  const at = (t) => Math.floor(t * SR);
  return {
    L,
    kick(t, amp = 0.9) {
      const s0 = at(t);
      for (let i = 0; i < SR * 0.22 && s0 + i < n; i++) {
        const x = i / SR;
        L[s0 + i] += amp * Math.sin(2 * Math.PI * (50 + 90 * Math.exp(-x / 0.03)) * x) * Math.exp(-x / 0.07);
      }
    },
    snare(t, amp = 0.5) {
      const s0 = at(t);
      for (let i = 0; i < SR * 0.16 && s0 + i < n; i++) {
        const x = i / SR;
        L[s0 + i] += amp * (rnd() * Math.exp(-x / 0.045) + 0.5 * Math.sin(2 * Math.PI * 190 * x) * Math.exp(-x / 0.03));
      }
    },
    hat(t, amp = 0.14) {
      const s0 = at(t);
      let prev = 0;
      for (let i = 0; i < SR * 0.04 && s0 + i < n; i++) {
        const w = rnd();
        // high-passed noise
        L[s0 + i] += amp * (w - prev) * Math.exp(-(i / SR) / 0.012);
        prev = w;
      }
    },
    // A sung or played note: harmonics, a soft attack, held.
    note(t, f, dur, amp = 0.25) {
      const s0 = at(t);
      for (let i = 0; i < SR * dur && s0 + i < n; i++) {
        const x = i / SR;
        const env = Math.min(1, x / 0.025) * Math.min(1, (dur - x) / 0.06);
        let v = 0;
        for (let h = 1; h <= 6; h++) v += Math.sin(2 * Math.PI * f * h * x * (1 + 0.004 * Math.sin(2 * Math.PI * 5.5 * x))) / h;
        L[s0 + i] += amp * env * v * 0.6;
      }
    },
    // A chord struck on a piano or guitar: sharp-ish attack, decays.
    chord(t, root, amp = 0.3, dur = 1.2) {
      const s0 = at(t);
      for (let i = 0; i < SR * dur && s0 + i < n; i++) {
        const x = i / SR;
        const env = Math.min(1, x / 0.006) * Math.exp(-x / 0.5);
        let v = 0;
        for (const m of [1, 1.26, 1.5, 2]) v += Math.sin(2 * Math.PI * root * m * x) + 0.4 * Math.sin(2 * Math.PI * root * m * 2 * x);
        L[s0 + i] += amp * env * v * 0.25;
      }
    },
    bass(t, f, dur, amp = 0.35) {
      const s0 = at(t);
      for (let i = 0; i < SR * dur && s0 + i < n; i++) {
        const x = i / SR;
        L[s0 + i] += amp * Math.min(1, x / 0.01) * Math.min(1, (dur - x) / 0.05) * Math.tanh(2 * Math.sin(2 * Math.PI * f * x));
      }
    },
    pad(t, f, dur, amp = 0.08) {
      const s0 = at(t);
      for (let i = 0; i < SR * dur && s0 + i < n; i++) {
        const x = i / SR;
        const env = Math.min(1, x / 0.4) * Math.min(1, (dur - x) / 0.4);
        L[s0 + i] += amp * env * (Math.sin(2 * Math.PI * f * x) + Math.sin(2 * Math.PI * f * 1.5 * x) + Math.sin(2 * Math.PI * f * 2.01 * x));
      }
    },
    rnd,
  };
}

const done = (name, k, beat, ignore, extra = {}) => {
  for (let i = 0; i < k.L.length; i++) k.L[i] = Math.tanh(k.L[i] * 0.9);
  return { name, samples: k.L, beat: beat.sort((a, b) => a - b), ignore: ignore.sort((a, b) => a - b), ...extra };
};

/** Dance: kick on every beat, snare on 2 and 4, hats between. */
export function dance(bpm = 126, dur = 32) {
  const p = 60 / bpm;
  const k = kit(Math.floor(SR * dur));
  const beat = [];
  const ignore = [];
  for (let b = 0; 0.4 + b * p < dur - 0.3; b++) {
    const t = 0.4 + b * p;
    k.kick(t);
    if (b % 2 === 1) k.snare(t, 0.4);
    beat.push(t);
    k.hat(t + p / 2);
    ignore.push(t + p / 2);
    if (b % 4 === 0) k.bass(t, [55, 49, 65.4, 43.6][(b / 4) % 4], p * 4 - 0.05, 0.16);
  }
  return done("dance 126", k, beat, ignore);
}

/** Hip-hop: a syncopated kick, snare on 2 and 4, swung hats, and a voice that comes in off the beat. */
export function hiphop(bpm = 90, dur = 36) {
  const p = 60 / bpm;
  const k = kit(Math.floor(SR * dur), 11);
  const beat = [];
  const ignore = [];
  for (let b = 0; 0.3 + b * p < dur - 0.4; b++) {
    const t = 0.3 + b * p;
    const pos = b % 4;
    if (pos === 0 || pos === 2) (k.kick(t), beat.push(t));
    if (pos === 1 || pos === 3) (k.snare(t), beat.push(t));
    if (pos === 1) (k.kick(t + p * 0.5, 0.75), beat.push(t + p * 0.5));
    k.hat(t + p * 0.58, 0.1);
    ignore.push(t + p * 0.58);
    if (pos === 0) k.bass(t, [49, 55][Math.floor(b / 4) % 2], p * 1.8, 0.22);
    // The voice: phrases starting a little before or after the beat, as sung lines do.
    if (b >= 8 && pos !== 3) {
      const off = [0.31, 0.72, 0.18][pos] * p;
      k.note(t + off, [220, 247, 262, 196][(b * 5) % 4], p * 0.55, 0.3);
      ignore.push(t + off);
    }
  }
  return done("hip-hop 90 with a voice", k, beat, ignore);
}

/** Ballad: no drums. Chords struck on the beat, a held melody over them. */
export function ballad(bpm = 72, dur = 34) {
  const p = 60 / bpm;
  const k = kit(Math.floor(SR * dur), 3);
  const beat = [];
  const ignore = [];
  for (let b = 0; 0.5 + b * p < dur - 1; b++) {
    const t = 0.5 + b * p;
    if (b % 2 === 0) {
      k.chord(t, [130.8, 110, 87.3, 98][Math.floor(b / 4) % 4], 0.34);
      beat.push(t);
    }
    if (b >= 4 && b % 4 === 1) {
      k.note(t + p * 0.4, [330, 294, 262, 294][Math.floor(b / 4) % 4], p * 2.2, 0.16);
      ignore.push(t + p * 0.4);
    }
  }
  return done("ballad 72, no drums", k, beat, ignore);
}

/** Trap: slow heavy kick and snare, a long bass, and hats that break into fast rolls. */
export function trap(bpm = 140, dur = 34) {
  const p = 60 / bpm;
  const k = kit(Math.floor(SR * dur), 5);
  const beat = [];
  const ignore = [];
  for (let b = 0; 0.35 + b * p < dur - 0.5; b++) {
    const t = 0.35 + b * p;
    const pos = b % 8;
    if (pos === 0 || pos === 3 || pos === 5) {
      k.kick(t, 0.95);
      k.bass(t, 41, p * 1.6, 0.3);
      beat.push(t);
    }
    if (pos === 4) (k.snare(t, 0.6), beat.push(t));
    // hats on every half beat, with a roll of six in the last beat of the bar
    if (pos === 7) for (let r = 0; r < 6; r++) (k.hat(t + (r * p) / 6, 0.1), ignore.push(t + (r * p) / 6));
    else for (let r = 0; r < 2; r++) (k.hat(t + (r * p) / 2, 0.1), r && ignore.push(t + p / 2));
  }
  return done("trap 140 with hat rolls", k, beat, ignore);
}

/** One tempo, then another. */
export function tempoChange(dur = 36) {
  const k = kit(Math.floor(SR * dur), 9);
  const beat = [];
  const ignore = [];
  let t = 0.4;
  let b = 0;
  while (t < dur - 0.4) {
    const p = t < 17 ? 60 / 100 : 60 / 134;
    k.kick(t);
    if (b % 2 === 1) k.snare(t, 0.4);
    beat.push(t);
    k.hat(t + p / 2);
    ignore.push(t + p / 2);
    t += p;
    b++;
  }
  return done("tempo change, 100 then 134", k, beat, ignore);
}

/** A beat, eight seconds of nothing but a held chord, then the beat again. */
export function breakdown(bpm = 120, dur = 36) {
  const p = 60 / bpm;
  const k = kit(Math.floor(SR * dur), 13);
  const beat = [];
  const ignore = [];
  k.pad(11.5, 110, 9.5, 0.1);
  for (let b = 0; 0.5 + b * p < dur - 0.4; b++) {
    const t = 0.5 + b * p;
    if (t > 12 && t < 20.4) continue;
    k.kick(t);
    if (b % 2 === 1) k.snare(t, 0.45);
    beat.push(t);
    k.hat(t + p / 2);
    ignore.push(t + p / 2);
  }
  return done("breakdown: beat, held chord, beat", k, beat, ignore, { quiet: [12.3, 20.2] });
}

/** Three in a bar: a low hit on one, much lighter chords on two and three. */
export function waltz(bpm = 150, dur = 30) {
  const p = 60 / bpm;
  const k = kit(Math.floor(SR * dur), 17);
  const beat = [];
  const main = [];
  const ignore = [];
  for (let b = 0; 0.4 + b * p < dur - 0.6; b++) {
    const t = 0.4 + b * p;
    if (b % 3 === 0) {
      k.kick(t, 0.6);
      k.bass(t, [65.4, 49, 55, 49][Math.floor(b / 3) % 4], p * 0.9, 0.2);
      main.push(t);
    } else k.chord(t, [261.6, 196, 220, 196][Math.floor(b / 3) % 4], 0.2, 0.3);
    beat.push(t);
  }
  return done("waltz 150", k, beat, ignore, { main });
}

/** A soft verse and a loud chorus of the same beat (the verse about 8 dB down, as on a finished record). */
export function quietLoud(bpm = 110, dur = 36) {
  const p = 60 / bpm;
  const k = kit(Math.floor(SR * dur), 21);
  const beat = [];
  const ignore = [];
  for (let b = 0; 0.4 + b * p < dur - 0.4; b++) {
    const t = 0.4 + b * p;
    const loud = t > 18 ? 1 : 0.4;
    k.kick(t, 0.9 * loud);
    if (b % 2 === 1) k.snare(t, 0.5 * loud);
    beat.push(t);
    k.hat(t + p / 2, 0.14 * loud);
    ignore.push(t + p / 2);
    if (b % 4 === 0) k.chord(t, [110, 98, 130.8, 87.3][Math.floor(b / 4) % 4], 0.12 + 0.1 * loud, p * 3.5);
  }
  return done("soft verse then loud chorus, 110", k, beat, ignore);
}

export const ALL = [dance, hiphop, ballad, trap, tempoChange, breakdown, waltz, quietLoud];
