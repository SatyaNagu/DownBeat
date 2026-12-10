import { useRef } from "react";

/** The edits that change the whole video, each a channel on the desk. */
export type ChannelKey = "slide" | "bloom" | "light" | "contrast" | "warmth" | "colour";
/** A channel keeps its setting while its eye is closed, the way a fader keeps its place when muted. */
export type Channel = { on: boolean; v: number };
export type DeskState = Record<ChannelKey, Channel>;

type Spec = {
  key: ChannelKey;
  name: string;
  /** "amount" runs from nothing to full. "bend" runs both ways from a middle that changes nothing. */
  kind: "amount" | "bend";
  /** Where the fader goes back to on a double click. */
  home: number;
  says: (v: number) => string;
  title: string;
};

const share = (v: number) => `${Math.round(v * 100)}%`;
const bend = (less: string, more: string) => (v: number) => (v === 0 ? "as shot" : `${Math.round(Math.abs(v) * 100)}% ${v < 0 ? less : more}`);

export const CHANNELS: Spec[] = [
  { key: "slide", name: "Slide", kind: "amount", home: 0.6, says: share, title: "Each photo is thrown in on its hit, from a different side every time. Higher throws it further." },
  { key: "bloom", name: "Bloom", kind: "amount", home: 0.6, says: share, title: "The bright parts of each photo glow in their own colours, harder on the beat." },
  { key: "light", name: "Light", kind: "bend", home: 0, says: bend("darker", "brighter"), title: "The whole video, brighter or darker." },
  { key: "contrast", name: "Contrast", kind: "bend", home: 0, says: bend("softer", "harder"), title: "The whole video, softer or harder." },
  { key: "warmth", name: "Warmth", kind: "bend", home: 0, says: bend("cooler", "warmer"), title: "The whole video, cooler or warmer." },
  { key: "colour", name: "Colour", kind: "bend", home: 0, says: bend("less colour", "more colour"), title: "The whole video, with less colour or more. All the way down is black and white." },
];

/** A new project starts with the glow and nothing else: sliding waits to be turned up. */
export const DESK_AT_FIRST: DeskState = {
  slide: { on: true, v: 0 },
  bloom: { on: true, v: 0.6 },
  light: { on: true, v: 0 },
  contrast: { on: true, v: 0 },
  warmth: { on: true, v: 0 },
  colour: { on: true, v: 0 },
};

/** What a channel does to the video right now: nothing while its eye is closed. */
export const heard = (c: Channel) => (c.on ? c.v : 0);

/** An eye, open or shut. Open, its iris takes the colour of the photo on screen. */
export function Eye({ open }: { open: boolean }) {
  return (
    <svg className="eye" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" data-open={open || undefined}>
      {open ? (
        <>
          <path className="eye-lid" d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" />
          <circle className="eye-iris" cx="12" cy="12" r="3.4" />
        </>
      ) : (
        <>
          <path className="eye-lid" d="M2.5 10.5S6 16 12 16s9.5-5.5 9.5-5.5" />
          <path className="eye-lid" d="M5.2 14.4 3.6 16.6M9.3 15.8l-.7 2.6M14.7 15.8l.7 2.6M18.8 14.4l1.6 2.2" />
        </>
      )}
    </svg>
  );
}

type Props = {
  desk: DeskState;
  /** A fader was moved. */
  onMove(key: ChannelKey, v: number): void;
  /** An eye was pressed: the edit goes off or comes back, and the stage shows the difference. */
  onEye(key: ChannelKey): void;
};

/**
 * The look of the video, mixed the way sound is: one fader for each edit, and under each an
 * eye that takes the edit away and brings it back.
 */
export function Desk({ desk, onMove, onEye }: Props) {
  const held = useRef<ChannelKey | null>(null);

  const read = (e: React.PointerEvent, spec: Spec) => {
    const r = e.currentTarget.getBoundingClientRect();
    // The top and bottom few pixels both mean "all the way", so the ends are easy to reach.
    const up = 1 - Math.min(1, Math.max(0, (e.clientY - r.top - 5) / Math.max(1, r.height - 10)));
    if (spec.kind === "amount") return up < 0.04 ? 0 : Math.round(up * 100) / 100;
    const v = up * 2 - 1;
    // The middle holds on a little, so "as shot" is easy to come back to.
    return Math.abs(v) < 0.08 ? 0 : Math.round(v * 100) / 100;
  };

  return (
    <section className="tile desk" aria-label="The look of the video">
      {CHANNELS.map((spec, i) => {
        const c = desk[spec.key];
        // A fader that sits at nothing has nothing to hide, so it has no eye.
        const idle = c.v === 0;
        const level = spec.kind === "amount" ? c.v : (c.v + 1) / 2;
        const step = (by: number) => onMove(spec.key, Math.min(1, Math.max(spec.kind === "amount" ? 0 : -1, Math.round((c.v + by) * 100) / 100)));
        return (
          <div key={spec.key} className="chan" data-key={spec.key} data-kind={spec.kind} data-off={!c.on || undefined} data-idle={idle || undefined} data-neg={c.v < 0 || undefined} data-gap={i === 2 || undefined}>
            <div
              className="fader"
              role="slider"
              tabIndex={0}
              aria-label={spec.name}
              aria-orientation="vertical"
              aria-valuemin={spec.kind === "amount" ? 0 : -100}
              aria-valuemax={100}
              aria-valuenow={Math.round(c.v * 100)}
              aria-valuetext={c.on ? spec.says(c.v) : "off"}
              title={`${spec.title} Drag to set, double click to put it back.`}
              style={{ "--at": level, "--v": c.v } as React.CSSProperties}
              onPointerDown={(e) => {
                if (e.button !== 0) return;
                e.currentTarget.setPointerCapture(e.pointerId);
                held.current = spec.key;
                onMove(spec.key, read(e, spec));
              }}
              onPointerMove={(e) => held.current === spec.key && onMove(spec.key, read(e, spec))}
              onPointerUp={() => (held.current = null)}
              onPointerCancel={() => (held.current = null)}
              onDoubleClick={() => onMove(spec.key, spec.home)}
              onKeyDown={(e) => {
                if (e.key === "ArrowUp" || e.key === "ArrowRight") {
                  e.preventDefault();
                  step(0.05);
                } else if (e.key === "ArrowDown" || e.key === "ArrowLeft") {
                  e.preventDefault();
                  step(-0.05);
                } else if (e.key === "Home" || e.key === "0") {
                  e.preventDefault();
                  onMove(spec.key, spec.home);
                }
              }}
            >
              <i className="fader-fill" />
              <i className="fader-cap" />
            </div>
            <span className="chan-name">{spec.name}</span>
            <button
              className="chan-eye press"
              aria-pressed={c.on}
              aria-label={`${spec.name}: ${c.on ? "showing. Press to see the video without it." : "hidden. Press to bring it back."}`}
              title={c.on ? `See the video without ${spec.name.toLowerCase()}` : `Bring ${spec.name.toLowerCase()} back`}
              // An edit that changes nothing has nothing to compare.
              disabled={idle}
              onClick={() => onEye(spec.key)}
            >
              <Eye open={c.on} />
            </button>
          </div>
        );
      })}
    </section>
  );
}
