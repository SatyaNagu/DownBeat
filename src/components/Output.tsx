import { useEffect, useState } from "react";
import { canMake } from "../montage/export";

export type FrameKey = "wide" | "square" | "tall";
/** How large and how smooth the exported video is. `size` is the frame's short side in pixels. */
export type Out = { size: number; fps: number };

export const SHAPES: Record<FrameKey, { name: string; ratio: number; gw: number; gh: number }> = {
  wide: { name: "Wide, 16:9", ratio: 16 / 9, gw: 24, gh: 13.5 },
  square: { name: "Square, 1:1", ratio: 1, gw: 17, gh: 17 },
  tall: { name: "Tall, 9:16", ratio: 9 / 16, gw: 12, gh: 21 },
};
export const SIZES = [
  { size: 720, name: "720p" },
  { size: 1080, name: "1080p" },
  { size: 1440, name: "1440p" },
  { size: 2160, name: "4K" },
];
export const RATES = [60, 30, 24];
export const OUT_AT_FIRST: Out = { size: 1080, fps: 30 };

/** The frame in pixels: `size` along its short side, in this shape. */
export function frameSize(shape: FrameKey, size: number) {
  const long = Math.round((size * 16) / 9 / 2) * 2;
  return shape === "wide" ? { w: long, h: size } : shape === "tall" ? { w: size, h: long } : { w: size, h: size };
}
export const sizeName = (size: number) => SIZES.find((s) => s.size === size)?.name ?? `${size}p`;

type Props = {
  shape: FrameKey;
  onShape(shape: FrameKey): void;
  out: Out;
  onOut(out: Out): void;
  ready: boolean;
  /** How far the render has got, 0 to 1, or null when nothing is rendering. */
  rendering: number | null;
  onExport(): void;
  /** What the button says under its name. */
  note: string;
};

/**
 * What comes out: the video's shape, and a pad like a drum machine's where one press picks
 * both how large the video is and how many frames a second it has. Under them, the button that makes it.
 */
export function Output({ shape, onShape, out, onOut, ready, rendering, onExport, note }: Props) {
  // Sizes this computer cannot encode are found out once for each shape, and their pads go dark.
  const [cannot, setCannot] = useState<Record<string, boolean>>({});
  useEffect(() => {
    let live = true;
    for (const { size } of SIZES) {
      const { w, h } = frameSize(shape, size);
      void canMake(w, h).then((ok) => live && !ok && setCannot((c) => ({ ...c, [`${shape}${size}`]: true })));
    }
    return () => void (live = false);
  }, [shape]);
  const blocked = (size: number) => !!cannot[`${shape}${size}`];

  // A size that turns out not to be possible falls back to the largest one that is.
  useEffect(() => {
    if (!blocked(out.size)) return;
    const best = [...SIZES].reverse().find((s) => s.size < out.size && !blocked(s.size));
    if (best) onOut({ ...out, size: best.size });
  });

  const busy = rendering !== null;
  return (
    <section className="tile output" aria-label="What comes out">
      <div className="out-in">
        <div className="frames" role="radiogroup" aria-label="Video shape">
          {(Object.keys(SHAPES) as FrameKey[]).map((k) => (
            <button key={k} role="radio" aria-checked={shape === k} aria-label={SHAPES[k].name} title={SHAPES[k].name} className="frame-opt press" disabled={busy} onClick={() => onShape(k)}>
              <i style={{ width: SHAPES[k].gw, height: SHAPES[k].gh }} />
            </button>
          ))}
        </div>

        <div className="pads" role="radiogroup" aria-label="How large the video is, and how many frames a second">
          <span className="pads-corner">fps</span>
          {SIZES.map((s) => (
            <span key={s.size} className="pads-size" data-on={out.size === s.size || undefined} data-no={blocked(s.size) || undefined}>
              {s.name}
            </span>
          ))}
          {RATES.map((fps) => (
            <div key={fps} className="pads-row">
              <span className="pads-rate" data-on={out.fps === fps || undefined}>
                {fps}
              </span>
              {SIZES.map((s) => {
                const { w, h } = frameSize(shape, s.size);
                const on = out.size === s.size && out.fps === fps;
                return (
                  <button
                    key={s.size}
                    role="radio"
                    aria-checked={on}
                    className="pad press"
                    disabled={busy || blocked(s.size)}
                    aria-label={`${s.name}, ${fps} frames a second`}
                    title={blocked(s.size) ? `This computer cannot make ${s.name} video` : `${w} by ${h}, ${fps} frames a second`}
                    onClick={() => onOut({ size: s.size, fps })}
                  />
                );
              })}
            </div>
          ))}
        </div>

        <button className="export press" data-busy={busy || undefined} disabled={!ready} onClick={onExport} style={{ "--done": rendering ?? 0 } as React.CSSProperties}>
          <span className="export-fill" />
          <span className="export-text">{busy ? `Rendering ${Math.round(rendering * 100)}%` : "Export video"}</span>
          <small>{note}</small>
        </button>
      </div>
    </section>
  );
}
