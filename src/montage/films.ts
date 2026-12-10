/*
 * Colour for the montage: a film for a single photo, and a grade for the whole video.
 * Both are baked into a copy of the photo once, so playing and exporting stay as fast
 * as they were. Nothing here needs the canvas to filter for itself, so the result is
 * the same in every browser engine.
 */

export type Pic = CanvasImageSource & { width: number; height: number };

/** The grade of the whole video. Each value runs from -1 to 1, and 0 leaves the photo as it is. */
export type Grade = { light: number; contrast: number; warmth: number; colour: number };
export const NO_GRADE: Grade = { light: 0, contrast: 0, warmth: 0, colour: 0 };
export const gradeIsOff = (g: Grade) => !g.light && !g.contrast && !g.warmth && !g.colour;

type RGB = [number, number, number];

export type Film = {
  key: string;
  name: string;
  /** The colour that marks this film on a photo's strip. */
  tint: string;
  /** Brighter or darker, in stops. */
  exposure?: number;
  /** -1 flat to 1 hard. */
  contrast?: number;
  /** 0 to 1: blacks lifted to grey and whites held back, as on old prints. */
  fade?: number;
  /** 1 leaves the colours alone, 0 is black and white. */
  saturation?: number;
  /** -1 cool to 1 warm. */
  temp?: number;
  /** A colour pushed into the dark parts, and one into the bright parts. */
  shadows?: RGB;
  highlights?: RGB;
  /** 0 to 1: darker corners. */
  vignette?: number;
  /** 0 to 1: light that got into the camera. */
  leak?: number;
  /** 0 to 1: the bright parts spread into a soft glow. */
  mist?: number;
  /** 0 to 1: detail lost, as a cheap lens or a tape loses it. */
  soften?: number;
  /** Red and blue pulled apart sideways, as a share of the width. */
  shift?: number;
  /** 0 to 1: the lines of a television picture. */
  lines?: number;
  /** The orange date in the corner. */
  stamp?: boolean;
  /** 0 to 1: grain that moves, drawn as the video plays. */
  grain?: number;
  /** 0 to 1: specks and scratches that come and go. */
  dust?: number;
};

/** The films a photo can be shot on. New looks first, then the old cameras. */
export const FILMS: Film[] = [
  { key: "honey", name: "Honey", tint: "#f2b35d", exposure: 0.06, contrast: -0.08, fade: 0.28, saturation: 0.94, temp: 0.4, highlights: [0.1, 0.05, -0.1], shadows: [0.05, 0, -0.06], grain: 0.14 },
  { key: "chrome", name: "Chrome", tint: "#e0483a", contrast: 0.42, saturation: 1.32, temp: 0.08, shadows: [-0.04, 0, 0.08], highlights: [0.05, 0.02, -0.03], vignette: 0.22 },
  { key: "blockbuster", name: "Blockbuster", tint: "#2bb3b1", contrast: 0.24, saturation: 1.06, shadows: [-0.3, 0.1, 0.26], highlights: [0.24, 0.08, -0.22], vignette: 0.18 },
  { key: "haze", name: "Haze", tint: "#d9a6ff", mist: 0.85, contrast: -0.14, fade: 0.2, saturation: 1.06, temp: 0.1, highlights: [0.06, 0, 0.09] },
  { key: "disposable", name: "Disposable", tint: "#ff9a3c", exposure: 0.14, contrast: 0.34, saturation: 1.16, temp: 0.16, shadows: [-0.08, 0.12, -0.03], highlights: [0.12, 0.06, -0.08], vignette: 0.6, grain: 0.42, stamp: true },
  { key: "instant", name: "Instant", tint: "#bfe3d0", fade: 0.55, contrast: -0.2, saturation: 0.84, temp: 0.1, shadows: [-0.05, 0.05, 0.14], highlights: [0.1, 0.08, -0.03], vignette: 0.32, grain: 0.2 },
  { key: "super8", name: "Super 8", tint: "#d97b2b", contrast: 0.16, saturation: 1.22, temp: 0.42, fade: 0.22, shadows: [0.08, -0.02, -0.1], highlights: [0.14, 0.06, -0.14], vignette: 0.75, leak: 0.6, soften: 0.25, grain: 0.7, dust: 0.8 },
  { key: "expired", name: "Expired", tint: "#c75bb0", fade: 0.36, contrast: -0.04, saturation: 0.9, shadows: [0.14, -0.1, 0.16], highlights: [-0.05, 0.1, -0.08], vignette: 0.36, leak: 0.85, grain: 0.5 },
  { key: "digicam", name: "Digicam", tint: "#6fb7ff", exposure: 0.2, contrast: 0.16, saturation: 1.1, temp: -0.14, highlights: [0, 0.02, 0.07], soften: 0.35, grain: 0.1, stamp: true },
  { key: "tape", name: "Tape", tint: "#7a6cff", contrast: -0.1, fade: 0.22, saturation: 0.8, shadows: [0, -0.02, 0.12], shift: 0.0045, lines: 0.6, soften: 0.5, grain: 0.34 },
  { key: "noir", name: "Noir", tint: "#d8d8e0", saturation: 0, contrast: 0.55, vignette: 0.5, grain: 0.4 },
  { key: "sepia", name: "Sepia", tint: "#b08a5a", saturation: 0, contrast: 0.1, fade: 0.32, shadows: [0.1, 0.03, -0.09], highlights: [0.14, 0.08, -0.12], vignette: 0.8, grain: 0.6, dust: 0.6 },
];

const byKey = new Map(FILMS.map((f) => [f.key, f]));
export const filmOf = (key: string | null | undefined): Film | null => (key ? (byKey.get(key) ?? null) : null);

/** Tells two bakes apart: the same photo with the same film and grade is only baked once. */
export function lookKey(film: Film | null, grade: Grade) {
  const g = gradeIsOff(grade) ? "" : [grade.light, grade.contrast, grade.warmth, grade.colour].map((v) => Math.round(v * 100)).join(",");
  return `${film?.key ?? ""}|${g}`;
}

function canvas(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
/** An S-curve through the middle for more contrast, a pull towards grey for less. */
function curve(x: number, c: number) {
  if (c > 0) {
    const s = x * x * (3 - 2 * x);
    return x + (s - x) * Math.min(1.6, c * 1.5);
  }
  return x + (0.5 - x) * -c * 0.6;
}

/** A matrix that deepens or drains colour, keeping how bright each pixel looks. */
function satMatrix(s: number): number[] {
  const r = 0.2126;
  const g = 0.7152;
  const b = 0.0722;
  return [r + (1 - r) * s, g - g * s, b - b * s, r - r * s, g + (1 - g) * s, b - b * s, r - r * s, g - g * s, b + (1 - b) * s];
}

/**
 * The film and the grade as numbers: a curve for each channel, a colour mix, a second curve
 * for each channel, and a last colour mix. Every pixel takes the same four steps.
 */
function recipe(film: Film | null, grade: Grade) {
  const A = [new Float32Array(256), new Float32Array(256), new Float32Array(256)];
  const B = [new Float32Array(256), new Float32Array(256), new Float32Array(256)];
  const gain = Math.pow(2, film?.exposure ?? 0);
  const temp = film?.temp ?? 0;
  const tempGain = [1 + 0.14 * temp, 1 + 0.02 * temp, 1 - 0.16 * temp];
  const fade = film?.fade ?? 0;
  const sh = film?.shadows ?? [0, 0, 0];
  const hi = film?.highlights ?? [0, 0, 0];
  const warm = [1 + 0.16 * grade.warmth, 1 + 0.02 * grade.warmth, 1 - 0.18 * grade.warmth];
  // Light bends the middle and keeps black black and white white.
  const gamma = Math.pow(2, -grade.light * 0.9);
  for (let c = 0; c < 3; c++) {
    for (let v = 0; v < 256; v++) {
      let x = (v / 255) * gain * tempGain[c];
      x = curve(clamp01(x), film?.contrast ?? 0);
      x = fade * 0.11 + x * (1 - fade * 0.17);
      A[c][v] = x * 255;

      let y = v / 255;
      y += sh[c] * (1 - y) * (1 - y) * 0.3 + hi[c] * y * y * 0.3;
      y = Math.pow(clamp01(y), gamma);
      y = curve(y, grade.contrast);
      y *= warm[c];
      B[c][v] = y * 255;
    }
  }
  const s1 = film?.saturation ?? 1;
  const s2 = grade.colour >= 0 ? 1 + grade.colour * 0.9 : 1 + grade.colour;
  return { A, B, M1: s1 === 1 ? null : satMatrix(s1), M2: s2 === 1 ? null : satMatrix(s2) };
}

function hash(n: number) {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

/** The date as a cheap camera printed it: '98 12 25. */
function stampText(when: number) {
  const d = new Date(when);
  const two = (n: number) => String(n).padStart(2, "0");
  return `'${two(d.getFullYear() % 100)} ${two(d.getMonth() + 1)} ${two(d.getDate())}`;
}

export type BakeOptions = {
  /** Makes one photo's light leak differ from the next one's. */
  seed?: number;
  /** When the photo was taken, for the date in the corner. */
  date?: number;
};

/**
 * A copy of the photo as it looks on this film, under this grade. The copy is the same
 * size as the photo. Grain and dust are not baked: they move, so they are drawn as the video plays.
 */
export function bake(src: Pic, film: Film | null, grade: Grade, opts: BakeOptions = {}): HTMLCanvasElement {
  const w = src.width;
  const h = src.height;
  const out = canvas(w, h);
  const g = out.getContext("2d", { willReadFrequently: true })!;
  g.imageSmoothingQuality = "high";

  // Detail a cheap lens or a tape never recorded: the photo is drawn small, then back up.
  const soft = film?.soften ?? 0;
  if (soft > 0) {
    const k = 1 / (1 + soft * 3 * Math.max(1, Math.max(w, h) / 1024));
    const small = canvas(w * k, h * k);
    const sg = small.getContext("2d")!;
    sg.imageSmoothingQuality = "high";
    sg.drawImage(src, 0, 0, small.width, small.height);
    g.drawImage(small, 0, 0, w, h);
  } else {
    g.drawImage(src, 0, 0, w, h);
  }

  const { A, B, M1, M2 } = recipe(film, grade);
  const image = g.getImageData(0, 0, w, h);
  const d = image.data;
  const [Ar, Ag, Ab] = A;
  const [Br, Bg, Bb] = B;
  for (let i = 0; i < d.length; i += 4) {
    let r = Ar[d[i]];
    let gg = Ag[d[i + 1]];
    let b = Ab[d[i + 2]];
    if (M1) {
      const r1 = M1[0] * r + M1[1] * gg + M1[2] * b;
      const g1 = M1[3] * r + M1[4] * gg + M1[5] * b;
      b = M1[6] * r + M1[7] * gg + M1[8] * b;
      r = r1;
      gg = g1;
    }
    r = Br[r < 0 ? 0 : r > 255 ? 255 : r | 0];
    gg = Bg[gg < 0 ? 0 : gg > 255 ? 255 : gg | 0];
    b = Bb[b < 0 ? 0 : b > 255 ? 255 : b | 0];
    if (M2) {
      const r1 = M2[0] * r + M2[1] * gg + M2[2] * b;
      const g1 = M2[3] * r + M2[4] * gg + M2[5] * b;
      b = M2[6] * r + M2[7] * gg + M2[8] * b;
      r = r1;
      gg = g1;
    }
    d[i] = r;
    d[i + 1] = gg;
    d[i + 2] = b;
  }

  // A worn tape: red drifts one way and blue the other.
  const shift = Math.round((film?.shift ?? 0) * w);
  if (shift > 0) {
    const row = new Uint8ClampedArray(w * 4);
    for (let y = 0; y < h; y++) {
      const at = y * w * 4;
      row.set(d.subarray(at, at + w * 4));
      for (let x = 0; x < w; x++) {
        d[at + x * 4] = row[Math.min(w - 1, x + shift) * 4];
        d[at + x * 4 + 2] = row[Math.max(0, x - shift) * 4 + 2];
      }
    }
  }
  g.putImageData(image, 0, 0);
  if (!film) return out;

  // The bright parts spread: a tiny copy, stretched back over the photo as light.
  if (film.mist) {
    const tiny = canvas(Math.max(8, w / 22), Math.max(8, h / 22));
    const tg = tiny.getContext("2d")!;
    tg.imageSmoothingQuality = "high";
    tg.drawImage(out, 0, 0, tiny.width, tiny.height);
    const mid = canvas(tiny.width * 3, tiny.height * 3);
    const mg = mid.getContext("2d")!;
    mg.imageSmoothingQuality = "high";
    mg.drawImage(tiny, 0, 0, mid.width, mid.height);
    g.globalCompositeOperation = "screen";
    g.globalAlpha = 0.55 * film.mist;
    g.drawImage(mid, 0, 0, w, h);
    g.globalAlpha = 1;
    g.globalCompositeOperation = "source-over";
  }

  const seed = opts.seed ?? 0;
  if (film.leak) {
    // Light through the camera's back: from one edge, warm, never in the same place twice.
    const side = hash(seed + 3) < 0.5 ? 0 : 1;
    const at = 0.15 + 0.7 * hash(seed + 11);
    const cx = side ? w * (1.02 - 0.06 * hash(seed + 5)) : w * (-0.02 + 0.06 * hash(seed + 5));
    const cy = h * at;
    const reach = Math.max(w, h) * (0.45 + 0.3 * hash(seed + 7));
    const leak = g.createRadialGradient(cx, cy, 0, cx, cy, reach);
    const a = 0.75 * film.leak;
    leak.addColorStop(0, `rgba(255, 196, 120, ${a})`);
    leak.addColorStop(0.35, `rgba(255, 96, 54, ${a * 0.6})`);
    leak.addColorStop(0.7, `rgba(214, 40, 96, ${a * 0.22})`);
    leak.addColorStop(1, "rgba(214, 40, 96, 0)");
    g.globalCompositeOperation = "screen";
    g.fillStyle = leak;
    g.fillRect(0, 0, w, h);
    g.globalCompositeOperation = "source-over";
  }

  if (film.lines) {
    const step = Math.max(2, Math.round(h / 240));
    g.fillStyle = `rgba(0, 0, 0, ${0.3 * film.lines})`;
    for (let y = 0; y < h; y += step) g.fillRect(0, y, w, Math.max(1, Math.round(step / 2.5)));
  }

  if (film.vignette) {
    const v = g.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.28, w / 2, h / 2, Math.hypot(w, h) * 0.56);
    v.addColorStop(0, "rgba(0, 0, 0, 0)");
    v.addColorStop(1, `rgba(0, 0, 0, ${0.78 * film.vignette})`);
    g.fillStyle = v;
    g.fillRect(0, 0, w, h);
  }

  if (film.stamp) {
    const size = Math.round(Math.min(w, h) * 0.05);
    g.font = `700 ${size}px "Courier New", ui-monospace, monospace`;
    g.textAlign = "right";
    g.textBaseline = "alphabetic";
    g.shadowColor = "rgba(255, 96, 20, 0.9)";
    g.shadowBlur = size * 0.35;
    g.fillStyle = "#ffb04a";
    g.fillText(stampText(opts.date ?? Date.now()), w - size * 0.9, h - size * 0.8);
    g.shadowBlur = 0;
    g.shadowColor = "transparent";
  }
  return out;
}

let grainTile: HTMLCanvasElement | null = null;
/** A square of grey noise. Laid over the frame, it darkens and lightens it by small amounts. */
function grain() {
  if (grainTile) return grainTile;
  const size = 192;
  grainTile = canvas(size, size);
  const g = grainTile.getContext("2d")!;
  const image = g.createImageData(size, size);
  const d = image.data;
  let seed = 9173;
  for (let i = 0; i < d.length; i += 4) {
    seed = (seed * 16807) % 2147483647;
    const a = seed / 2147483647;
    seed = (seed * 16807) % 2147483647;
    // Two throws added: most grains are faint, a few are strong.
    const v = 128 + (a + seed / 2147483647 - 1) * 110;
    d[i] = d[i + 1] = d[i + 2] = v;
    d[i + 3] = 255;
  }
  g.putImageData(image, 0, 0);
  return grainTile;
}

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

/**
 * What a film does that will not hold still: grain that changes eighteen times a second,
 * and specks and scratches that come and go. Drawn over the finished frame at time `t`.
 */
export function drawGrain(ctx: Ctx, W: number, H: number, t: number, amount: number, dust: number) {
  if (amount <= 0 && dust <= 0) return;
  const tick = Math.floor(t * 18);
  if (amount > 0) {
    const tile = grain();
    // A grain is the same share of the picture at any size, so 4K does not look cleaner than the preview.
    const k = Math.max(1, Math.min(W, H) / 620);
    const ox = Math.floor(hash(tick) * tile.width);
    const oy = Math.floor(hash(tick + 71) * tile.height);
    ctx.save();
    ctx.globalCompositeOperation = "overlay";
    ctx.globalAlpha = Math.min(1, 0.5 * amount);
    ctx.imageSmoothingEnabled = true;
    const step = tile.width * k;
    for (let y = -oy * k; y < H; y += step) {
      for (let x = -ox * k; x < W; x += step) ctx.drawImage(tile, x, y, step, step);
    }
    ctx.restore();
  }
  if (dust > 0) {
    const unit = Math.min(W, H) / 540;
    const slow = Math.floor(t * 9);
    ctx.save();
    const specks = Math.floor(hash(slow + 5) * 4 * dust + 0.4);
    for (let i = 0; i < specks; i++) {
      const x = hash(slow * 7 + i * 13) * W;
      const y = hash(slow * 11 + i * 29) * H;
      const r = (0.8 + 2.2 * hash(slow + i * 3)) * unit;
      ctx.fillStyle = hash(slow + i) < 0.7 ? "rgba(12, 8, 6, 0.6)" : "rgba(255, 244, 228, 0.5)";
      ctx.beginPath();
      ctx.ellipse(x, y, r, r * (0.5 + hash(i + slow * 3)), hash(i * 5 + slow) * 3, 0, Math.PI * 2);
      ctx.fill();
    }
    // Now and then, a scratch runs down the frame for a moment.
    const run = Math.floor(t * 1.6);
    if (hash(run * 3 + 1) < 0.45 * dust) {
      const x = (0.08 + 0.84 * hash(run * 17)) * W + Math.sin(t * 40) * unit;
      ctx.strokeStyle = "rgba(255, 244, 228, 0.22)";
      ctx.lineWidth = Math.max(1, unit * 0.8);
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + unit * 3 * (hash(run) - 0.5), H);
      ctx.stroke();
    }
    ctx.restore();
  }
}
