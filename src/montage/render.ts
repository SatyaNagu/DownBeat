import { segmentAt, type Plan } from "./plan";

export type Drawable = CanvasImageSource & { width: number; height: number };
export type Shot = { img: Drawable; back: Drawable; bloom: Drawable };
/** The choices that change how the video looks, apart from where the cuts fall. */
export type Look = {
  /** Seconds the picture takes to fade to black at the end. 0 for a hard stop. */
  fade: number;
  /** Whether the bright parts of each photo glow, harder on the beat. */
  bloom: boolean;
};
type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

/** How far past the photo's edge its bloom texture extends, as a share of the photo's size. */
export const BLOOM_PAD = 0.16;

function hash(n: number) {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

function lastBeat(beats: number[], t: number) {
  let lo = 0;
  let hi = beats.length - 1;
  if (hi < 0 || beats[0] > t) return -Infinity;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (beats[mid] <= t) lo = mid;
    else hi = mid - 1;
  }
  return beats[lo];
}

/**
 * Draws the montage as it looks at time `t`. The preview and the exported video
 * both come from this one function, so what you watch is what you get.
 *
 * Returns which segment is showing and how hard the beat is hitting (1 on the beat,
 * falling to 0), for the interface to glow along with.
 */
export function drawFrame(ctx: Ctx, W: number, H: number, t: number, plan: Plan, shotFor: (photo: number) => Shot, look: Look) {
  const seg = segmentAt(plan, t);
  const local = Math.max(0, t - seg.start);
  const p = Math.min(1, local / Math.max(0.001, seg.end - seg.start));
  const beat = lastBeat(plan.beats, t);
  const sinceBeat = t - beat;
  const onBeat = Number.isFinite(sinceBeat);

  // A slow push in or pull out, a kick on the cut, and a smaller kick on every beat the photo is held through.
  const drift = 0.05 * (seg.n % 2 === 0 ? p : 1 - p);
  const punch = (seg.down ? 0.075 : 0.045) * Math.exp(-local / 0.12);
  const pulse = beat > seg.start + 0.05 ? 0.016 * Math.exp(-sinceBeat / 0.1) : 0;
  const zoom = 1 + drift + punch + pulse;

  const { img, back, bloom } = shotFor(seg.photo);
  const iw = img.width;
  const ih = img.height;

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "source-over";
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, W, H);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";

  // How much of the photo filling the frame would cut away.
  const pa = iw / ih;
  const fa = W / H;
  const lost = 1 - Math.min(pa, fa) / Math.max(pa, fa);

  // Where the photo ends up on the frame; the bloom is laid over the same place.
  let x: number;
  let y: number;
  let dw: number;
  let dh: number;

  if (lost > 0.34) {
    // Too much to lose: show the photo over a blurred copy of itself.
    const bs = Math.max(W / back.width, H / back.height) * (1.12 + drift + punch * 2);
    ctx.drawImage(back, (W - back.width * bs) / 2, (H - back.height * bs) / 2, back.width * bs, back.height * bs);
    ctx.fillStyle = "rgba(9, 7, 14, 0.42)";
    ctx.fillRect(0, 0, W, H);
    // Shown whole would leave it small, so it is let a little past the frame's edges: most of the photo, larger.
    const whole = Math.min(W / iw, H / ih);
    const s = Math.min(Math.max(W / iw, H / ih), whole * 1.24) * (0.95 + drift + punch + pulse);
    dw = iw * s;
    dh = ih * s;
    x = (W - dw) / 2;
    y = (H - dh) / 2;
    ctx.save();
    ctx.shadowColor = "rgba(0, 0, 0, 0.55)";
    ctx.shadowBlur = Math.max(W, H) * 0.03;
    ctx.drawImage(img, x, y, dw, dh);
    ctx.restore();
  } else {
    const s = Math.max(W / iw, H / ih) * zoom;
    dw = iw * s;
    dh = ih * s;
    // Drift sideways a little too, never further than the picture has room for.
    const roomX = (dw - W) / 2;
    const roomY = (dh - H) / 2;
    x = (W - dw) / 2 + (hash(seg.n) - 0.5) * 2 * Math.min(roomX, W * 0.02) * (p - 0.5) * 2;
    y = (H - dh) / 2 + (hash(seg.n + 17) - 0.5) * 2 * Math.min(roomY, H * 0.02) * (p - 0.5) * 2;
    ctx.drawImage(img, x, y, dw, dh);
  }

  // Bloom: the photo's own bright, vivid parts, blurred and laid back over it as light.
  // Always a little, more on every beat, most on a cut.
  if (look.bloom) {
    const beatGlow = onBeat ? Math.exp(-sinceBeat / 0.24) : 0;
    const cutGlow = (seg.down ? 1 : 0.6) * Math.exp(-local / 0.3);
    ctx.globalCompositeOperation = "screen";
    ctx.globalAlpha = Math.min(1, 0.14 + 0.62 * beatGlow + 0.35 * cutGlow);
    ctx.drawImage(bloom, x - dw * BLOOM_PAD, y - dh * BLOOM_PAD, dw * (1 + 2 * BLOOM_PAD), dh * (1 + 2 * BLOOM_PAD));
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
  }

  // Darker corners pull the eye in.
  const v = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.hypot(W, H) * 0.6);
  v.addColorStop(0, "rgba(0, 0, 0, 0)");
  v.addColorStop(1, "rgba(0, 0, 0, 0.32)");
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, W, H);

  // The cut itself: a flash, gone within a few frames.
  const flash = seg.n === 0 ? 0 : (seg.down ? 0.2 : 0.09) * Math.exp(-local / 0.07);
  if (flash > 0.004) {
    ctx.fillStyle = `rgba(255, 255, 255, ${flash.toFixed(3)})`;
    ctx.fillRect(0, 0, W, H);
  }

  const left = plan.t1 - t;
  if (look.fade > 0 && left < look.fade) {
    ctx.fillStyle = `rgba(0, 0, 0, ${(1 - Math.max(0, left) / look.fade).toFixed(3)})`;
    ctx.fillRect(0, 0, W, H);
  }

  return { seg, kick: onBeat ? Math.exp(-sinceBeat / 0.2) : 0 };
}
