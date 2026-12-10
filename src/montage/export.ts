import {
  AudioBufferSource,
  BufferTarget,
  CanvasSource,
  Mp4OutputFormat,
  Output,
  canEncodeAudio,
  getFirstEncodableAudioCodec,
  getFirstEncodableVideoCodec,
} from "mediabunny";
import { fullSize, type Photo } from "../media/photos";
import { bake, gradeIsOff, type Grade } from "./films";
import type { Plan } from "./plan";
import { drawFrame, type Drawable, type Look } from "./render";
import { filmFor, seedOf, shotOf } from "./shots";

export type ExportJob = {
  plan: Plan;
  look: Look;
  /** The grade of the whole video. Each photo's film comes with the photo. */
  grade: Grade;
  photos: Photo[];
  audio: AudioBuffer;
  width: number;
  height: number;
  fps?: number;
  signal?: AbortSignal;
  /** Called as frames are finished: how far along (0..1) and the song time just drawn. */
  onProgress?: (done: number, time: number) => void;
};

/** The part of the song the montage uses, ending in the same fade the preview plays. */
function cutAudio(audio: AudioBuffer, t0: number, t1: number, fadeSeconds: number) {
  const rate = audio.sampleRate;
  const from = Math.max(0, Math.floor(t0 * rate));
  const length = Math.max(1, Math.min(audio.length, Math.ceil(t1 * rate)) - from);
  const out = new AudioBuffer({ length, numberOfChannels: audio.numberOfChannels, sampleRate: rate });
  const fade = Math.min(length, Math.round(fadeSeconds * rate));
  for (let ch = 0; ch < audio.numberOfChannels; ch++) {
    const data = audio.getChannelData(ch).slice(from, from + length);
    for (let i = 0; i < fade; i++) data[length - 1 - i] *= i / fade;
    out.copyToChannel(data, ch);
  }
  return out;
}

const VIDEO_CODECS = ["avc", "vp9", "av1"] as const;
const makes = new Map<string, Promise<boolean>>();
/** Whether this computer can encode video at this size. Asked once for each size. */
export function canMake(width: number, height: number): Promise<boolean> {
  const key = `${width}x${height}`;
  let answer = makes.get(key);
  if (!answer) {
    answer = getFirstEncodableVideoCodec(
      new Mp4OutputFormat().getSupportedVideoCodecs().filter((c) => (VIDEO_CODECS as readonly string[]).includes(c)),
      { width, height },
    ).then(
      (codec) => !!codec,
      () => false,
    );
    makes.set(key, answer);
  }
  return answer;
}

/** Bits a second for the picture: more for a larger frame, and more again for more frames. */
export const videoBitrate = (width: number, height: number, fps: number) => Math.min(90_000_000, Math.round(width * height * 4.2 * Math.pow(fps / 30, 0.6)));

let ownAac: Promise<void> | null = null;
/**
 * Chrome and Edge encode AAC sound themselves. Safari, which the Mac app runs on, only does from
 * macOS 26. Where the engine cannot, an encoder that ships with the app takes over. It is loaded
 * only then, and only once.
 */
function readyForSound() {
  ownAac ??= (async () => {
    if (await canEncodeAudio("aac")) return;
    const { registerAacEncoder } = await import("@mediabunny/aac-encoder");
    registerAacEncoder();
  })();
  return ownAac;
}

/**
 * Renders the montage to an MP4, frame by frame, with the browser's own encoder.
 * It does not play in real time: each frame is drawn for its exact moment, so the
 * cuts land on the beat however fast or slow the computer is.
 */
export async function exportMontage(job: ExportJob): Promise<Blob> {
  const { plan, look, grade, photos, audio, width, height, signal, onProgress } = job;
  const fps = job.fps ?? 30;
  const format = new Mp4OutputFormat();

  const videoCodec = await getFirstEncodableVideoCodec(
    format.getSupportedVideoCodecs().filter((c) => c === "avc" || c === "vp9" || c === "av1"),
    { width, height },
  );
  if (!videoCodec) throw new Error("Video cannot be encoded here. In a browser, use Chrome or Edge. The Mac app needs macOS 13.3 or newer.");
  await readyForSound().catch(() => {});
  const audioCodec = await getFirstEncodableAudioCodec(
    format.getSupportedAudioCodecs().filter((c) => c === "aac" || c === "opus"),
    { numberOfChannels: audio.numberOfChannels, sampleRate: audio.sampleRate },
  );

  // A montage without its song is not worth saving, so this stops here instead of exporting silence.
  if (!audioCodec) throw new Error("The sound cannot be encoded here.");

  const canvas = new OffscreenCanvas(width, height);
  const ctx = canvas.getContext("2d", { alpha: false })!;
  const output = new Output({ format, target: new BufferTarget() });
  const video = new CanvasSource(canvas, { codec: videoCodec, bitrate: videoBitrate(width, height, fps), keyFrameInterval: 2 });
  output.addVideoTrack(video, { frameRate: fps });
  const sound = new AudioBufferSource({ codec: audioCodec, bitrate: 192_000 });
  output.addAudioTrack(sound);

  // Full-size photos are big, so only a handful are kept at a time; the montage moves forward, not back.
  const side = Math.max(width, height);
  const cache = new Map<string, Drawable>();
  const need = async (photo: Photo) => {
    if (cache.has(photo.id)) return;
    if (cache.size >= 6) {
      const oldest = cache.keys().next().value as string;
      const gone = cache.get(oldest)!;
      if (gone !== photos.find((p) => p.id === oldest)?.img && "close" in gone) (gone as ImageBitmap).close();
      cache.delete(oldest);
    }
    const full = await fullSize(photo, side);
    const film = filmFor(photo);
    if (!film && gradeIsOff(grade)) {
      cache.set(photo.id, full);
      return;
    }
    // The film and the grade, baked into the full-size photo once, the same way the preview bakes its smaller one.
    cache.set(photo.id, bake(full, film, grade, { seed: seedOf(photo), date: photo.file?.lastModified }));
    if (full !== photo.img && "close" in full) (full as ImageBitmap).close();
  };

  try {
    await output.start();
    await sound.add(cutAudio(audio, plan.t0, plan.t1, look.fade));
    sound.close();

    const frames = Math.max(1, Math.round((plan.t1 - plan.t0) * fps));
    let seg = -1;
    for (let f = 0; f < frames; f++) {
      if (signal?.aborted) throw new DOMException("Export cancelled", "AbortError");
      // The middle of the frame's time on screen, so a cut lands on the frame nearest the hit, never a whole frame late.
      const t = plan.t0 + (f + 0.5) / fps;
      // Find this frame's photo before drawing, so its full-size copy is ready.
      let k = Math.max(0, seg);
      while (k + 1 < plan.segs.length && plan.segs[k + 1].start <= t) k++;
      if (k !== seg) {
        seg = k;
        await need(photos[plan.segs[k].photo]);
      }
      drawFrame(
        ctx,
        width,
        height,
        t,
        plan,
        (i) => {
          // The soft copy behind the photo and its glow are small, so the preview's own are used.
          const shot = shotOf(photos[i], grade);
          return { ...shot, img: cache.get(photos[i].id) ?? shot.img };
        },
        look,
      );
      await video.add(f / fps, 1 / fps);
      onProgress?.((f + 1) / frames, t);
    }
    video.close();
    await output.finalize();
  } catch (err) {
    await output.cancel().catch(() => {});
    throw err;
  } finally {
    for (const [id, bmp] of cache) {
      if (bmp !== photos.find((p) => p.id === id)?.img && "close" in bmp) (bmp as ImageBitmap).close();
    }
  }

  return new Blob([output.target.buffer!], { type: "video/mp4" });
}
