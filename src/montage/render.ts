import type { Hit } from "../audio/analyze";
import { drawGrain } from "./films";
import { segmentAt, type Plan } from "./plan";

export type Drawable = CanvasImageSource & { width: number; height: number };
export type Shot = {
  img: Drawable;
  back: Drawable;
  bloom: Drawable;
  /** How much moving grain and dust the photo's film has. Missing or 0 for none. */
  grain?: number;
  dust?: number;
};
/** The choices that change how the video looks, apart from where the cuts fall. */
export type Look = {
  /** Seconds the picture takes to fade to black at the end. 0 for a hard stop. */
  fade: number;
  /** How much the bright parts of each photo glow, harder on the beat. 0 for none, 1 for the most. */
  bloom: number;
  /** How far each photo slides in on its cut. 0 for a plain cut, 1 for a full throw from off the frame. */
  slide: number;
};

/** The bloom that was the only strength before it could be set: the fader's starting point. */
export const BLOOM_USUAL = 0.6;
type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

/** How far past the photo's edge its bloom texture extends, as a share of the photo's size. */
export const BLOOM_PAD = 0.16;

function hash(n: number) {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

function lastHit(hits: Hit[], t: number): Hit | null {
  let lo = 0;
  let hi = hits.length - 1;
  if (hi < 0 || hits[0].t > t) return null;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (hits[mid].t <= t) lo = mid;
    else hi = mid - 1;
  }
  return hits[lo];
}

/** Seconds a photo takes to fade in where nothing hits. */
const SOFT = 0.4;
/** Seconds a photo takes to drift in where nothing hits, when photos slide. */
const SOFT_SLIDE = 0.75;

/** Past the mark and back: a thrown photo overshoots its place a little, then settles. */
function settle(u: number) {
  const c = 1.15;
  const k = u - 1;
  return 1 + (c + 1) * k * k * k + c * k * k;
}

/**
 * Where a photo comes from when it slides in. Each cut gets its own direction, tilt and
 * distance, worked out from its place in the montage: it looks thrown by hand, and it is
 * the same throw every time the video is played or exported.
 */
function throwOf(n: number) {
  const side = (k: number) => Math.floor(hash(k * 3.7 + 1) * 8);
  let from = side(n);
  // Never from the same side twice running.
  if (n > 0 && from === side(n - 1)) from = (from + 3) % 8;
  const angle = (from / 8) * Math.PI * 2 + (hash(n + 5) - 0.5) * 0.6;
  return { dx: Math.cos(angle), dy: Math.sin(angle), tilt: (hash(n + 9) - 0.5) * 2, reach: 0.85 + 0.3 * hash(n + 13) };
}

/**
 * Puts one photo on the frame: filling it, or shown whole over a blurred copy of itself
 * when filling would cut too much away. Returns where the photo ended up.
 */
function place(ctx: Ctx, W: number, H: number, shot: Shot, n: number, p: number, punch: number, pulse: number, alpha: number) {
  const { img, back } = shot;
  const iw = img.width;
  const ih = img.height;
  // A slow push in or pull out for as long as the photo is held.
  const drift = 0.05 * (n % 2 === 0 ? p : 1 - p);

  // How much of the photo filling the frame would cut away.
  const pa = iw / ih;
  const fa = W / H;
  const lost = 1 - Math.min(pa, fa) / Math.max(pa, fa);

  let x: number;
  let y: number;
  let dw: number;
  let dh: number;
  ctx.globalAlpha = alpha;
  if (lost > 0.34) {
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
    const s = Math.max(W / iw, H / ih) * (1 + drift + punch + pulse);
    dw = iw * s;
    dh = ih * s;
    // Drift sideways a little too, never further than the picture has room for.
    const roomX = (dw - W) / 2;
    const roomY = (dh - H) / 2;
    x = (W - dw) / 2 + (hash(n) - 0.5) * 2 * Math.min(roomX, W * 0.02) * (p - 0.5) * 2;
    y = (H - dh) / 2 + (hash(n + 17) - 0.5) * 2 * Math.min(roomY, H * 0.02) * (p - 0.5) * 2;
    ctx.drawImage(img, x, y, dw, dh);
  }
  ctx.globalAlpha = 1;
  return { x, y, dw, dh };
}

/**
 * Draws the montage as it looks at time `t`. The preview and the exported video
 * both come from this one function, so what you watch is what you get.
 *
 * Returns which segment is showing and how hard the music is hitting (up to 1 on a hit,
 * falling to 0, and 0 throughout a passage with no hits), for the interface to glow along with.
 */
export function drawFrame(ctx: Ctx, W: number, H: number, t: number, plan: Plan, shotFor: (photo: number) => Shot, look: Look) {
  const seg = segmentAt(plan, t);
  const local = Math.max(0, t - seg.start);
  const p = Math.min(1, local / Math.max(0.001, seg.end - seg.start));
  const hit = lastHit(plan.hits, t);
  const since = hit ? t - hit.t : Infinity;
  const power = hit ? hit.s : 0;

  // A kick on a cut that lands on a hit, and a smaller one on each hit the photo is held through.
  // Nothing moves where nothing in the music does.
  // In a rapid run the cuts themselves are the effect: a smaller kick, no white flash, less
  // bloom, so the screen does not strobe.
  const before = seg.n > 0 ? plan.segs[seg.n - 1] : null;
  const rapid = seg.end - seg.start < 0.25 || (before !== null && seg.start - before.start < 0.25);
  const punch = seg.soft ? 0 : (rapid ? 0.03 : seg.down ? 0.075 : 0.045) * Math.exp(-local / 0.12);
  const pulse = hit && hit.t > seg.start + 0.05 ? 0.018 * power * Math.exp(-since / 0.1) : 0;

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "source-over";
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, W, H);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";

  // Where nothing hits, the photo fades in over the one before instead of cutting.
  let shown = 1;
  const length = seg.end - seg.start;
  const softFor = look.slide > 0 ? Math.min(SOFT_SLIDE, length * 0.9) : SOFT;
  if (seg.soft && seg.n > 0 && local < softFor) {
    const f = local / softFor;
    shown = f * f * (3 - 2 * f);
    if (before) place(ctx, W, H, shotFor(before.photo), before.n, 1, 0, 0, 1);
  }

  // Sliding in: the photo is thrown onto the one before, fastest on the hit itself, and settles.
  // A hard hit throws it further than a soft one, and in a rapid run it only nudges in.
  let moved = false;
  if (look.slide > 0 && seg.n > 0) {
    const from = throwOf(seg.n);
    if (seg.soft) {
      if (local < softFor) {
        const rest = 1 - shown;
        ctx.save();
        ctx.translate(from.dx * W * 0.07 * look.slide * rest, from.dy * H * 0.07 * look.slide * rest);
        moved = true;
      }
    } else {
      const takes = Math.min(0.24 + 0.3 * look.slide, length * 0.85);
      if (local < takes) {
        const e = settle(local / takes);
        const rest = 1 - e;
        const far = (rapid ? 0.4 : seg.down ? 1 : 0.8) * (0.3 + 0.8 * look.slide) * from.reach;
        if (before) {
          // The photo before is still there underneath, sinking back as the new one lands.
          place(ctx, W, H, shotFor(before.photo), before.n, 1, 0, 0, 1);
          ctx.fillStyle = `rgba(0, 0, 0, ${(0.42 * Math.min(1, e)).toFixed(3)})`;
          ctx.fillRect(0, 0, W, H);
        }
        ctx.save();
        ctx.translate(W / 2 + from.dx * W * far * rest, H / 2 + from.dy * H * far * rest);
        ctx.rotate(from.tilt * (rapid ? 0.4 : 1) * (0.02 + 0.055 * look.slide) * rest);
        const grow = 1 + 0.05 * rest;
        ctx.scale(grow, grow);
        ctx.translate(-W / 2, -H / 2);
        moved = true;
      }
    }
  }
  const shot = shotFor(seg.photo);
  const { x, y, dw, dh } = place(ctx, W, H, shot, seg.n, p, punch, pulse, shown);

  // Bloom: the photo's own bright, vivid parts, blurred and laid back over it as light.
  // Always a little, more on every hit, most on a cut that lands on one.
  if (look.bloom > 0) {
    const hitGlow = power * Math.exp(-since / 0.24);
    const cutGlow = seg.soft ? 0 : (seg.down ? 1 : 0.6) * Math.exp(-local / 0.3);
    ctx.globalCompositeOperation = "screen";
    ctx.globalAlpha = Math.min(1, (0.14 + (rapid ? 0.35 : 1) * (0.62 * hitGlow + 0.35 * cutGlow)) * (look.bloom / BLOOM_USUAL)) * shown;
    ctx.drawImage(shot.bloom, x - dw * BLOOM_PAD, y - dh * BLOOM_PAD, dw * (1 + 2 * BLOOM_PAD), dh * (1 + 2 * BLOOM_PAD));
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
  }
  if (moved) ctx.restore();

  // Darker corners pull the eye in.
  const v = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.hypot(W, H) * 0.6);
  v.addColorStop(0, "rgba(0, 0, 0, 0)");
  v.addColorStop(1, "rgba(0, 0, 0, 0.32)");
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, W, H);

  // What the photo's film will not hold still: its grain, its dust.
  if (shot.grain || shot.dust) drawGrain(ctx, W, H, t, (shot.grain ?? 0) * shown, (shot.dust ?? 0) * shown);

  // The cut itself: a flash, gone within a few frames. A photo that slides in is its own event, so it flashes less.
  const flash = seg.n === 0 || seg.soft || rapid ? 0 : (seg.down ? 0.2 : 0.09) * (look.slide > 0 ? 0.4 : 1) * Math.exp(-local / 0.07);
  if (flash > 0.004) {
    ctx.fillStyle = `rgba(255, 255, 255, ${flash.toFixed(3)})`;
    ctx.fillRect(0, 0, W, H);
  }

  const left = plan.t1 - t;
  if (look.fade > 0 && left < look.fade) {
    ctx.fillStyle = `rgba(0, 0, 0, ${(1 - Math.max(0, left) / look.fade).toFixed(3)})`;
    ctx.fillRect(0, 0, W, H);
  }

  return { seg, kick: power * Math.exp(-since / 0.2) };
}
