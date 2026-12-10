import { BLOOM_PAD, type Drawable } from "../montage/render";

export type Photo = {
  id: string;
  name: string;
  /** Missing on the made-up photos the empty screen plays. */
  file?: File;
  /** A copy small enough to keep hundreds of in memory; the full photo is read again for export. */
  img: Drawable;
  /** A tiny blurred copy, drawn behind photos whose shape does not match the frame. */
  back: Drawable;
  /** Only the photo's bright, vivid parts, blurred: laid over the photo as its glow. */
  bloom: Drawable;
  thumb: string;
  /** The photo's own colour, lifted so it can light the interface. */
  color: string;
  /** The film this photo is on, by its key. Missing for a photo as it was shot. */
  film?: string | null;
  /** False while the photo's film is switched off: the film is kept, and not shown. */
  filmOn?: boolean;
  /** Where the photo's file is kept with its project, once it is. */
  saved?: string;
};

const PREVIEW_SIDE = 1024;
let seq = 0;

function fit(w: number, h: number, side: number) {
  const k = Math.min(1, side / Math.max(w, h));
  return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) };
}

function canvas(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}

/** Safari's canvas cannot blur what is drawn on it, so there the blur is worked out here instead. */
const canvasBlurs = (() => {
  const g = document.createElement("canvas").getContext("2d");
  return !!g && typeof g.filter === "string";
})();

/** One pass of a box blur along rows or columns. The edge pixel is carried outwards, so nothing bleeds in from outside. */
function box(src: Float32Array, dst: Float32Array, count: number, lines: number, r: number, step: number, stride: number) {
  const k = 1 / (2 * r + 1);
  for (let line = 0; line < lines; line++) {
    const at = line * stride;
    for (let c = 0; c < 4; c++) {
      const get = (j: number) => src[at + (j < 0 ? 0 : j >= count ? count - 1 : j) * step + c];
      let sum = 0;
      for (let j = -r; j <= r; j++) sum += get(j);
      for (let i = 0; i < count; i++) {
        dst[at + i * step + c] = sum * k;
        sum += get(i + r + 1) - get(i - r);
      }
    }
  }
}

/**
 * A Gaussian blur done by hand, for canvases that cannot do their own: three box blurs each
 * way come very close to one. Colours are weighted by how solid they are, so a see-through
 * edge does not darken. `saturate` deepens the colours the way the CSS filter of that name does.
 */
function blurByHand(g: CanvasRenderingContext2D, w: number, h: number, sigma: number, saturate = 1) {
  const image = g.getImageData(0, 0, w, h);
  const d = image.data;
  const a = new Float32Array(d.length);
  const b = new Float32Array(d.length);
  for (let i = 0; i < d.length; i += 4) {
    const solid = d[i + 3] / 255;
    a[i] = d[i] * solid;
    a[i + 1] = d[i + 1] * solid;
    a[i + 2] = d[i + 2] * solid;
    a[i + 3] = d[i + 3];
  }
  // Three box widths that together spread as far as the Gaussian would.
  let lo = Math.floor(Math.sqrt(4 * sigma * sigma + 1));
  if (lo % 2 === 0) lo--;
  const wide = Math.round((12 * sigma * sigma - 3 * lo * lo - 12 * lo - 9) / (-4 * lo - 4));
  for (let pass = 0; pass < 3; pass++) {
    const r = ((pass < wide ? lo : lo + 2) - 1) / 2;
    box(a, b, w, h, r, 4, w * 4);
    box(b, a, h, w, r, w * 4, 4);
  }
  const s = saturate;
  for (let i = 0; i < d.length; i += 4) {
    const k = a[i + 3] > 0 ? 255 / a[i + 3] : 0;
    const red = a[i] * k;
    const green = a[i + 1] * k;
    const blue = a[i + 2] * k;
    d[i] = (0.213 + 0.787 * s) * red + (0.715 - 0.715 * s) * green + (0.072 - 0.072 * s) * blue;
    d[i + 1] = (0.213 - 0.213 * s) * red + (0.715 + 0.285 * s) * green + (0.072 - 0.072 * s) * blue;
    d[i + 2] = (0.213 - 0.213 * s) * red + (0.715 - 0.715 * s) * green + (0.072 + 0.928 * s) * blue;
    d[i + 3] = a[i + 3];
  }
  g.putImageData(image, 0, 0);
}

export function backdrop(src: Drawable) {
  const { w, h } = fit(src.width, src.height, 72);
  const c = canvas(w, h);
  const g = c.getContext("2d", { willReadFrequently: true })!;
  if (canvasBlurs) g.filter = "blur(2.5px) saturate(1.25)";
  // Drawn a little oversize so the blur has no transparent edge to bleed in from.
  g.drawImage(src, -4, -4, w + 8, h + 8);
  if (!canvasBlurs) blurByHand(g, w, h, 2.5, 1.25);
  return c;
}

/**
 * What in this photo would glow: pixels count for more the brighter and more vivid
 * they are, dark ones drop out, and the result is blurred wide. Its colours are the
 * photo's own, so a sunset blooms orange and a neon sign blooms pink.
 */
export function bloomOf(src: Drawable) {
  const { w, h } = fit(src.width, src.height, 112);
  const lit = canvas(w, h);
  const g = lit.getContext("2d", { willReadFrequently: true })!;
  g.drawImage(src, 0, 0, w, h);
  const data = g.getImageData(0, 0, w, h);
  const d = data.data;
  for (let i = 0; i < d.length; i += 4) {
    const max = Math.max(d[i], d[i + 1], d[i + 2]);
    const min = Math.min(d[i], d[i + 1], d[i + 2]);
    const sat = max ? (max - min) / max : 0;
    const light = Math.min(1, Math.max(0, (max / 255 - 0.3) / 0.5));
    // Vivid light counts for more than white light, and all of it is lifted: blurring spreads it thin.
    const k = light * light * (3 - 2 * light) * (0.6 + 0.4 * sat) * 1.6;
    const grey = (d[i] + d[i + 1] + d[i + 2]) / 3;
    // Push each channel away from grey so the glow is more coloured than the photo.
    for (let c = 0; c < 3; c++) d[i + c] = Math.min(255, Math.max(0, (grey + (d[i + c] - grey) * 1.4) * k));
  }
  g.putImageData(data, 0, 0);
  const px = Math.round(w * BLOOM_PAD);
  const py = Math.round(h * BLOOM_PAD);
  const out = canvas(w + px * 2, h + py * 2);
  const o = out.getContext("2d", { willReadFrequently: !canvasBlurs })!;
  const spread = Math.max(2, Math.round(w * 0.055));
  if (canvasBlurs) o.filter = `blur(${spread}px)`;
  o.drawImage(lit, px, py);
  if (!canvasBlurs) blurByHand(o, out.width, out.height, spread);
  return out;
}

function rgbToHsl(r: number, g: number, b: number) {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  if (!d) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  let h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h = (h * 60 + 360) % 360;
  return [h, s, l];
}

/** The photo's dominant colour, with vivid pixels counting for more than grey ones. */
function colourOf(c: HTMLCanvasElement) {
  const g = c.getContext("2d", { willReadFrequently: true })!;
  const d = g.getImageData(0, 0, c.width, c.height).data;
  let r = 0;
  let gg = 0;
  let b = 0;
  let total = 0;
  for (let i = 0; i < d.length; i += 4) {
    const max = Math.max(d[i], d[i + 1], d[i + 2]);
    const min = Math.min(d[i], d[i + 1], d[i + 2]);
    const sat = max ? (max - min) / max : 0;
    const w = sat * sat + 0.02;
    r += d[i] * w;
    gg += d[i + 1] * w;
    b += d[i + 2] * w;
    total += w;
  }
  const [h, s] = rgbToHsl(r / total, gg / total, b / total);
  if (s < 0.08) return "hsl(250 100% 82%)";
  return `hsl(${h.toFixed(0)} ${Math.round(Math.max(62, Math.min(95, s * 130)))}% 72%)`;
}

function thumbnail(src: Drawable) {
  const { w, h } = fit(src.width, src.height, 220);
  const c = canvas(w, h);
  c.getContext("2d")!.drawImage(src, 0, 0, w, h);
  return new Promise<string>((resolve) => {
    c.toBlob((blob) => resolve(blob ? URL.createObjectURL(blob) : c.toDataURL("image/jpeg", 0.7)), "image/jpeg", 0.78);
  });
}

/**
 * The picture at a smaller size. Chrome and Edge resize as they copy. An engine that will not,
 * or that hands back the full size, gets the picture drawn small on a canvas instead.
 */
async function resized(src: ImageBitmap, w: number, h: number): Promise<Drawable> {
  try {
    const out = await createImageBitmap(src, { resizeWidth: w, resizeHeight: h, resizeQuality: "high" });
    if (out.width === w && out.height === h) return out;
    out.close();
  } catch {
    /* drawn below instead */
  }
  const c = canvas(w, h);
  const g = c.getContext("2d")!;
  g.imageSmoothingQuality = "high";
  g.drawImage(src, 0, 0, w, h);
  return c;
}

export async function loadPhoto(file: File): Promise<Photo> {
  const full = await createImageBitmap(file);
  const { w, h } = fit(full.width, full.height, PREVIEW_SIDE);
  const img = await resized(full, w, h);
  full.close();
  const back = backdrop(img);
  return { id: `p${++seq}`, name: file.name, file, img, back, bloom: bloomOf(img), thumb: await thumbnail(img), color: colourOf(back) };
}

/** The photo at the size the export needs, read fresh from the file. */
export async function fullSize(photo: Photo, side: number): Promise<Drawable> {
  if (!photo.file) return photo.img;
  const full = await createImageBitmap(photo.file);
  if (Math.max(full.width, full.height) <= side) return full;
  const { w, h } = fit(full.width, full.height, side);
  const out = await resized(full, w, h);
  full.close();
  return out;
}

export function releasePhoto(photo: Photo) {
  if (photo.thumb.startsWith("blob:")) URL.revokeObjectURL(photo.thumb);
  if ("close" in photo.img) (photo.img as ImageBitmap).close();
}

/** Stand-in pictures for the empty screen: soft shapes of light, a different mood each. */
export function demoPhotos(): Photo[] {
  const moods: [number, number, number][] = [
    [342, 22, 262],
    [262, 320, 200],
    [28, 345, 280],
    [168, 205, 268],
    [205, 262, 330],
    [320, 28, 250],
    [48, 20, 300],
    [188, 262, 150],
  ];
  return moods.map(([a, b, c], i) => {
    const el = canvas(640, 400);
    const g = el.getContext("2d")!;
    g.fillStyle = `hsl(${c} 38% 9%)`;
    g.fillRect(0, 0, 640, 400);
    const blob = (x: number, y: number, r: number, hue: number, alpha: number) => {
      const grad = g.createRadialGradient(x, y, 0, x, y, r);
      grad.addColorStop(0, `hsl(${hue} 92% 66% / ${alpha})`);
      grad.addColorStop(1, `hsl(${hue} 92% 66% / 0)`);
      g.fillStyle = grad;
      g.fillRect(0, 0, 640, 400);
    };
    const k = i * 1.7;
    blob(190 + 120 * Math.sin(k), 150 + 70 * Math.cos(k * 1.3), 300, a, 0.85);
    blob(470 + 90 * Math.cos(k * 0.8), 270 + 60 * Math.sin(k * 1.9), 260, b, 0.7);
    blob(330 + 160 * Math.sin(k * 2.3), 40 + 40 * Math.cos(k), 180, c, 0.5);
    const back = backdrop(el);
    return { id: `demo${i}`, name: "", img: el, back, bloom: bloomOf(el), thumb: el.toDataURL("image/jpeg", 0.6), color: `hsl(${a} 92% 74%)` };
  });
}

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
/** Camera file names count upwards, so sorting by name is sorting by when the photo was taken. */
export const byName = (a: File, b: File) => collator.compare(a.name, b.name);
