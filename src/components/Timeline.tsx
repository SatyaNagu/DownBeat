import { forwardRef, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from "react";
import type { Analysis } from "../audio/analyze";
import type { Photo } from "../media/photos";
import { filmOf } from "../montage/films";
import { stripOf } from "../montage/shots";
import { minLength, segmentAt, type Length, type Plan } from "../montage/plan";

export type TimelineHandle = {
  /** Moves the playhead and lights the waveform up to `t`. Called every frame. */
  frame(t: number, color: string): void;
};

export type Fade = { on: boolean; secs: number };

type Props = {
  analysis: Analysis;
  plan: Plan;
  /** The photos on the strips: the user's, or the stand-ins while there are none. */
  photos: Photo[];
  /** How many photos the user has added. 0 while the stand-ins are showing. */
  photoCount: number;
  song: { name: string; bpm: number } | null;
  listening: boolean;
  selected: number | null;
  fade: Fade;
  length: Length;
  onSeek(t: number): void;
  onRange(a: number, b: number, how: "move" | "a" | "b"): void;
  onLength(length: Length): void;
  /** Change whatever it takes (length, then pace) for every photo to appear. */
  onFitAll(): void;
  onFade(fade: Fade): void;
  onSwap(a: number, b: number): void;
  onRemove(photo: number): void;
  onSelect(photo: number | null): void;
  /** The films of the picked photo. While a photo is picked they lie under the photos, where the song usually is. */
  films?: React.ReactNode;
  onAddPhotos(): void;
  onAddSong(): void;
  hints: React.ReactNode;
};

type Drag = { n: number; dx: number; dy: number; over: number | null; out: boolean };

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
const PRESETS = [15, 30, 60];
const MAX_FADE = 8;

function loudest(an: Analysis, ta: number, tb: number) {
  const a = Math.max(0, Math.floor(ta * an.rmsRate));
  const b = Math.min(an.rms.length, Math.max(a + 1, Math.ceil(tb * an.rmsRate)));
  let v = 0;
  for (let i = a; i < b; i++) if (an.rms[i] > v) v = an.rms[i];
  return v;
}

function sizeCanvas(cv: HTMLCanvasElement) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = Math.max(1, Math.round(cv.clientWidth * dpr));
  const h = Math.max(1, Math.round(cv.clientHeight * dpr));
  if (cv.width !== w || cv.height !== h) {
    cv.width = w;
    cv.height = h;
  }
  return dpr;
}

export const Timeline = forwardRef<TimelineHandle, Props>(function Timeline(props, ref) {
  const { analysis: an, plan, photos, photoCount, song, selected, fade, length } = props;
  const { t0, t1 } = plan;
  const span = Math.max(0.001, t1 - t0);
  const hasPhotos = photoCount > 0;
  const hasSong = !!song;
  const fadeSecs = hasSong && fade.on ? Math.min(fade.secs, span) : 0;

  const trackRef = useRef<HTMLDivElement>(null);
  const stripsRef = useRef<HTMLDivElement>(null);
  const waveRef = useRef<HTMLCanvasElement>(null);
  const headRef = useRef<HTMLDivElement>(null);
  const overRef = useRef<HTMLCanvasElement>(null);
  const overTrackRef = useRef<HTMLDivElement>(null);
  const miniHeadRef = useRef<HTMLDivElement>(null);
  const last = useRef({ t: t0, color: "#b4a5ff", on: -1 });
  const [drag, setDrag] = useState<Drag | null>(null);
  const peekRef = useRef<HTMLDivElement>(null);
  const [peek, setPeek] = useState(0);
  const [size, setSize] = useState(0);

  const live = useRef(props);
  live.current = props;

  const paint = (t: number, color: string) => {
    last.current.t = t;
    last.current.color = color;
    const cv = waveRef.current;
    const track = trackRef.current;
    if (!cv || !track) return;
    const frac = Math.min(1, Math.max(0, (t - t0) / span));
    if (headRef.current) headRef.current.style.transform = `translateX(${(frac * track.clientWidth).toFixed(1)}px)`;
    if (miniHeadRef.current) miniHeadRef.current.style.left = `${((t / an.duration) * 100).toFixed(3)}%`;

    // Light the strip that is on screen.
    const on = segmentAt(plan, t).n;
    if (on !== last.current.on && stripsRef.current) {
      stripsRef.current.querySelector("[data-on]")?.removeAttribute("data-on");
      stripsRef.current.querySelector(`[data-n="${on}"]`)?.setAttribute("data-on", "");
      last.current.on = on;
    }

    const dpr = sizeCanvas(cv);
    const g = cv.getContext("2d")!;
    const W = cv.width;
    const H = cv.height;
    g.clearRect(0, 0, W, H);
    const step = 5 * dpr;
    const bar = 3 * dpr;
    const count = Math.floor(W / step);
    const floor = 12 * dpr;
    const mid = (H - floor) / 2;
    const played = frac * W;

    // The fade: the wave closes down to nothing over its length, as the sound does.
    const fadeX = W * (1 - fadeSecs / span);
    if (fadeSecs > 0) {
      g.beginPath();
      g.moveTo(fadeX, 1);
      g.lineTo(W, mid);
      g.lineTo(fadeX, mid * 2 - 1);
      g.closePath();
      g.fillStyle = "rgba(255, 255, 255, 0.045)";
      g.fill();
      g.strokeStyle = "rgba(255, 255, 255, 0.3)";
      g.lineWidth = dpr;
      g.beginPath();
      g.moveTo(fadeX, 1);
      g.lineTo(W, mid);
      g.lineTo(fadeX, mid * 2 - 1);
      g.stroke();
    }

    for (let i = 0; i < count; i++) {
      const x = i * step;
      const v = loudest(an, t0 + (i / count) * span, t0 + ((i + 1) / count) * span);
      const gain = fadeSecs > 0 && x > fadeX ? Math.max(0, (W - x) / (W - fadeX)) : 1;
      const h = Math.max(1.5 * dpr, Math.pow(v, 0.85) * (mid - 2 * dpr) * gain);
      g.fillStyle = x + bar <= played ? color : "rgba(255, 255, 255, 0.2)";
      g.beginPath();
      g.roundRect(x, mid - h, bar, h * 2, bar / 2);
      g.fill();
    }
    // The hits the picture follows, as dots under the wave: larger for harder ones. Where there are none, nothing hits.
    for (const h of plan.hits) {
      const x = ((h.t - t0) / span) * W;
      const ago = t - h.t;
      const lit = ago >= 0 && ago < 0.25;
      g.fillStyle = lit ? "#fff" : x <= played ? color : h.s >= 0.75 ? "rgba(255, 255, 255, 0.5)" : "rgba(255, 255, 255, 0.3)";
      g.beginPath();
      g.arc(Math.max(2 * dpr, x), H - 5 * dpr, (1.4 + 1.4 * h.s) * dpr * (lit ? 1.5 : 1), 0, Math.PI * 2);
      g.fill();
    }
  };

  useImperativeHandle(ref, () => ({ frame: paint }));

  // Repaint when anything the wave depends on changes while paused.
  useLayoutEffect(() => {
    last.current.on = -1;
    paint(Math.min(Math.max(last.current.t, t0), t1), last.current.color);
  });

  // The whole song, small: drawn once per song or resize.
  useLayoutEffect(() => {
    const cv = overRef.current;
    if (!cv) return;
    const dpr = sizeCanvas(cv);
    const g = cv.getContext("2d")!;
    const W = cv.width;
    const H = cv.height;
    g.clearRect(0, 0, W, H);
    const step = 3 * dpr;
    const count = Math.floor(W / step);
    g.fillStyle = "#8a7fa8";
    for (let i = 0; i < count; i++) {
      const v = loudest(an, (i / count) * an.duration, ((i + 1) / count) * an.duration);
      const h = Math.max(dpr, Math.pow(v, 0.85) * (H / 2 - dpr));
      g.fillRect(i * step, H / 2 - h, 1.5 * dpr, h * 2);
    }
  }, [an, size]);

  useEffect(() => {
    const el = trackRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // ----- Scrubbing on the wave -----
  const scrub = (e: React.PointerEvent) => {
    const r = e.currentTarget.getBoundingClientRect();
    props.onSeek(t0 + Math.min(0.999, Math.max(0, (e.clientX - r.left) / r.width)) * span);
  };

  // ----- Strips: click to pick, drag onto another to swap, drag up and out to remove -----
  const press = useRef<{ n: number; x: number; y: number; moved: boolean } | null>(null);
  const stripDown = (e: React.PointerEvent, n: number) => {
    if (!hasPhotos || e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    press.current = { n, x: e.clientX, y: e.clientY, moved: false };
  };
  const stripMove = (e: React.PointerEvent) => {
    const p = press.current;
    const row = stripsRef.current;
    if (!p || !row) return;
    const dx = e.clientX - p.x;
    const dy = e.clientY - p.y;
    if (!p.moved && Math.hypot(dx, dy) < 6) return;
    p.moved = true;
    const r = row.getBoundingClientRect();
    const out = e.clientY < r.top - 34;
    let over: number | null = null;
    if (!out && e.clientX >= r.left && e.clientX <= r.right) {
      const hit = segmentAt(plan, t0 + ((e.clientX - r.left) / r.width) * span);
      if (hit.photo !== plan.segs[p.n].photo) over = hit.n;
    }
    setDrag({ n: p.n, dx, dy, over, out });
  };
  const stripUp = () => {
    const p = press.current;
    press.current = null;
    if (!p) return;
    const seg = plan.segs[p.n];
    if (!p.moved) {
      props.onSelect(seg.photo === selected ? null : seg.photo);
      props.onSeek(seg.start);
    } else if (drag?.out) {
      props.onRemove(seg.photo);
    } else if (drag?.over != null) {
      props.onSwap(seg.photo, plan.segs[drag.over].photo);
    }
    setDrag(null);
  };

  // ----- Pointing along the photos: the lane swells under the pointer and a larger copy of that photo rises above it -----
  const hover = (e: React.PointerEvent) => {
    const row = stripsRef.current;
    if (!row || !hasPhotos || e.pointerType !== "mouse") return;
    const r = row.getBoundingClientRect();
    const x = Math.min(r.width, Math.max(0, e.clientX - r.left));
    row.style.setProperty("--mx", (x / r.width).toFixed(4));
    row.style.setProperty("--r", (110 / r.width).toFixed(4));
    row.setAttribute("data-hover", "");
    if (peekRef.current) peekRef.current.style.left = `${Math.min(r.width - 80, Math.max(80, x)).toFixed(1)}px`;
    const n = segmentAt(plan, t0 + Math.min(0.999, x / r.width) * span).n;
    if (n !== peek) setPeek(n);
  };
  const unhover = () => stripsRef.current?.removeAttribute("data-hover");

  // ----- The window on the whole song: drag it to move, drag an end to trim -----
  const win = useRef<{ kind: "move" | "a" | "b"; x: number; a: number; b: number } | null>(null);
  const snap = (t: number) => {
    if (t < 0.2) return 0;
    if (t > an.duration - 0.2) return an.duration;
    let best = t;
    let d = Infinity;
    for (const b of an.beats) {
      const k = Math.abs(b - t);
      if (k < d) {
        d = k;
        best = b;
      } else if (b > t) break;
    }
    return best;
  };
  const minLen = minLength(an);
  const winDown = (e: React.PointerEvent, kind: "move" | "a" | "b") => {
    if (!hasSong || e.button !== 0) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    win.current = { kind, x: e.clientX, a: t0, b: t1 };
  };
  const winMove = (e: React.PointerEvent) => {
    const w = win.current;
    const el = overTrackRef.current;
    if (!w || !el) return;
    const dt = ((e.clientX - w.x) / el.clientWidth) * an.duration;
    let a = w.a;
    let b = w.b;
    if (w.kind === "a") a = snap(Math.min(Math.max(0, w.a + dt), w.b - minLen));
    else if (w.kind === "b") b = snap(Math.max(Math.min(an.duration, w.b + dt), w.a + minLen));
    else {
      const len = w.b - w.a;
      a = snap(Math.min(Math.max(0, w.a + dt), an.duration - len));
      b = Math.min(an.duration, a + len);
    }
    if (a !== t0 || b !== t1) live.current.onRange(a, b, w.kind);
  };
  const winUp = () => {
    win.current = null;
  };
  // Pressing the song outside the window brings the window there, already in hand.
  const trackDown = (e: React.PointerEvent) => {
    if (!hasSong || e.button !== 0) return;
    const el = overTrackRef.current!;
    const r = el.getBoundingClientRect();
    const len = t1 - t0;
    const at = ((e.clientX - r.left) / r.width) * an.duration;
    const a = snap(Math.min(Math.max(0, at - len / 2), an.duration - len));
    const b = Math.min(an.duration, a + len);
    props.onRange(a, b, "move");
    el.setPointerCapture(e.pointerId);
    win.current = { kind: "move", x: e.clientX, a, b };
  };

  // ----- The fade: a value you drag, the way a 3D editor's number fields work. A click turns it on or off. -----
  const fadePress = useRef<{ x: number; secs: number; moved: boolean } | null>(null);
  const fadeDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    fadePress.current = { x: e.clientX, secs: fade.on ? fade.secs : 0, moved: false };
  };
  const fadeMove = (e: React.PointerEvent) => {
    const p = fadePress.current;
    if (!p) return;
    const dx = e.clientX - p.x;
    if (!p.moved && Math.abs(dx) < 4) return;
    p.moved = true;
    // Right is longer, left is shorter, 50px to the second: fine enough to set tenths.
    const secs = Math.round(Math.min(MAX_FADE, Math.max(0, p.secs + dx / 50)) * 10) / 10;
    props.onFade(secs < 0.15 ? { on: false, secs: fade.secs } : { on: true, secs });
  };
  const fadeUp = () => {
    const p = fadePress.current;
    fadePress.current = null;
    if (p && !p.moved) props.onFade({ on: !fade.on, secs: fade.secs });
  };
  const fadeKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowRight" || e.key === "ArrowUp") {
      e.preventDefault();
      props.onFade({ on: true, secs: Math.min(MAX_FADE, Math.round(((fade.on ? fade.secs : 0) + 0.1) * 10) / 10) });
    } else if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
      e.preventDefault();
      const secs = Math.round((fade.secs - 0.1) * 10) / 10;
      props.onFade(secs < 0.15 ? { on: false, secs: fade.secs } : { on: true, secs });
    }
  };

  const pct = (t: number) => `${(t / an.duration) * 100}%`;

  // ----- How the photos and the length match up -----
  const needed = plan.segs.length;
  const repeats = hasPhotos ? Math.max(0, needed - photoCount) : 0;
  const leftOut = hasPhotos && hasSong ? Math.max(0, photoCount - needed) : 0;
  // "14 of 50": the photos there are, of the photos this length needs.
  const tally = !hasPhotos ? "" : hasSong && needed !== photoCount ? `${Math.min(photoCount, needed)} of ${Math.max(photoCount, needed)}` : `${photoCount}`;
  let match = "None yet";
  if (hasPhotos && !hasSong) match = "Waiting for a song";
  else if (repeats > 0) match = `${repeats} come round again`;
  else if (leftOut > 0) match = `${leftOut} left out`;
  else if (hasPhotos) match = "Each shown once";
  const seam = hasPhotos && hasSong && repeats > 0 ? plan.segs[photoCount] : null;
  const filled = hasPhotos ? Math.min(1, photoCount / Math.max(needed, photoCount)) : 0;
  const used = hasPhotos ? Math.min(1, needed / Math.max(needed, photoCount)) : 0;

  const picked = selected === null ? null : (plan.segs.find((s) => s.photo === selected) ?? null);

  return (
    <div className="timeline" data-ghost={!hasSong || undefined} data-films={props.films ? "" : undefined}>
      {/* Photos */}
      <div className="lane-head" data-lane="photos">
        <div className="lane-text">
          <strong>
            Photos {hasPhotos && <b>{tally}</b>}
          </strong>
          <span data-warn={leftOut > 0 || undefined}>{match}</span>
          {/* Photos you have against photos this length needs: the gap is what repeats, the overflow what is left out. */}
          {hasPhotos && hasSong && (
            <i className="meter" data-over={leftOut > 0 || undefined}>
              <i style={{ width: `${(leftOut > 0 ? used : filled) * 100}%` }} />
            </i>
          )}
        </div>
        <button className="lane-btn press" data-main={!hasPhotos || undefined} onClick={props.onAddPhotos}>
          <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
            <path d="M8 2.5v11M2.5 8h11" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          </svg>
          {hasPhotos ? "Add" : "Add photos"}
        </button>
      </div>

      <div className="track" ref={trackRef}>
        <div className="strips" ref={stripsRef} data-dragging={drag ? "" : undefined} data-locked={!hasPhotos || undefined} onPointerMove={hover} onPointerLeave={unhover}>
          {plan.segs.map((s) => {
            const photo = photos[s.photo];
            const dragging = drag?.n === s.n;
            return (
              <div
                key={s.n}
                className="strip"
                data-n={s.n}
                data-again={(seam && s.n >= photoCount) || undefined}
                data-sel={(hasPhotos && s.photo === selected) || undefined}
                data-over={drag?.over === s.n || undefined}
                data-drag={dragging || undefined}
                data-out={(dragging && drag?.out) || undefined}
                style={{
                  "--c": ((s.start + s.end) / 2 - t0) / span,
                  left: `${((s.start - t0) / span) * 100}%`,
                  width: `${((s.end - s.start) / span) * 100}%`,
                  transform: dragging ? `translate(${drag.dx}px, ${drag.dy}px)` : undefined,
                } as React.CSSProperties}
                onPointerDown={(e) => stripDown(e, s.n)}
                onPointerMove={stripMove}
                onPointerUp={stripUp}
                onPointerCancel={stripUp}
              >
                <i style={{ backgroundImage: photo ? `url(${stripOf(photo)})` : undefined }} />
                {/* A photo on a film carries the film's colour along its foot */}
                {filmOf(photo?.film) && <b className="strip-film" data-off={photo.filmOn === false || undefined} style={{ background: filmOf(photo.film)!.tint, color: filmOf(photo.film)!.tint }} />}
              </div>
            );
          })}
{hasPhotos && plan.segs[peek] && (
            <div className="peek" ref={peekRef} aria-hidden="true">
              <i style={{ backgroundImage: photos[plan.segs[peek].photo] ? `url(${stripOf(photos[plan.segs[peek].photo])})` : undefined }} />
              <span>
                <b>Photo {plan.segs[peek].photo + 1}</b>
                {clock(plan.segs[peek].start - t0)}
              </span>
            </div>
          )}
          {/* Where the photos run out and the first one comes round again */}
          {seam && (
            <div className="seam" data-flip={(seam.start - t0) / span > 0.82 || undefined} style={{ left: `${((seam.start - t0) / span) * 100}%` }}>
              <span>
                <svg viewBox="0 0 16 16" width="11" height="11" aria-hidden="true">
                  <path d="M13 8a5 5 0 1 1-1.6-3.7M13 2.5v3h-3" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                Photo 1 again
              </span>
            </div>
          )}
        </div>
        <div className="wave-wrap">
          <canvas
            className="wave"
            ref={waveRef}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              scrub(e);
            }}
            onPointerMove={(e) => e.buttons === 1 && scrub(e)}
          />
        </div>
        <div className="playhead" ref={headRef} />
      </div>

      {/* Song */}
      <div className="lane-head" data-lane="song">
        <div className="lane-text">
          <strong title={song?.name}>{song ? song.name : "Song"}</strong>
          <span>{props.listening ? "Finding the beat" : song ? `${clock(an.duration)} long` : "None yet"}</span>
        </div>
        <button className="lane-btn press" data-main={!hasSong || undefined} onClick={props.onAddSong}>
          {hasSong ? (
            "Change"
          ) : (
            <>
              <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
                <path d="M8 2.5v11M2.5 8h11" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
              </svg>
              Add song
            </>
          )}
        </button>
      </div>

      {/* Length */}
      <div className="lane-head" data-lane="length">
        <div className="lane-text">
          <strong>
            Length <b>{hasSong ? clock(t1 - t0) : ""}</b>
          </strong>
        </div>
      </div>
      <div className="song" ref={overTrackRef} onPointerDown={trackDown} onPointerMove={winMove} onPointerUp={winUp} onPointerCancel={winUp}>
        <canvas className="song-wave" ref={overRef} />
        <div className="song-shade" style={{ left: 0, width: pct(t0) }} />
        <div className="song-shade" style={{ left: pct(t1), right: 0 }} />
        <div className="song-head" ref={miniHeadRef} />
        <div
          className="window"
          style={{ left: pct(t0), width: pct(t1 - t0) }}
          onPointerDown={(e) => winDown(e, "move")}
          onPointerMove={winMove}
          onPointerUp={winUp}
          onPointerCancel={winUp}
        >
          <div className="grip" data-end="a" onPointerDown={(e) => winDown(e, "a")} onPointerMove={winMove} onPointerUp={winUp} onPointerCancel={winUp} />
          <div className="grip" data-end="b" onPointerDown={(e) => winDown(e, "b")} onPointerMove={winMove} onPointerUp={winUp} onPointerCancel={winUp} />
        </div>
      </div>

      {props.films && (
        // The shelf points up at the photo it belongs to.
        <div className="under" style={{ "--c": picked ? ((picked.start + picked.end) / 2 - t0) / span : 0.5 } as React.CSSProperties}>
          {props.films}
        </div>
      )}

      <div className="foot">
        <div className="lengths" role="radiogroup" aria-label="How long the video runs">
          <button role="radio" aria-checked={length.kind === "fit"} className="chip press" disabled={!hasSong} onClick={() => props.onLength({ kind: "fit" })} title="Just long enough for every photo to appear once">
            Fit photos
          </button>
          {PRESETS.filter((s) => s < an.duration - 1 || !hasSong).map((s) => (
            <button key={s} role="radio" aria-checked={length.kind === "secs" && length.secs === s} className="chip press" disabled={!hasSong} onClick={() => props.onLength({ kind: "secs", secs: s })}>
              {clock(s)}
            </button>
          ))}
          <button role="radio" aria-checked={length.kind === "all"} className="chip press" disabled={!hasSong} onClick={() => props.onLength({ kind: "all" })}>
            Whole song
          </button>
          {leftOut > 0 && (
            <button className="chip fix press" onClick={props.onFitAll} title="Lengthens the video, and speeds up the cuts if the song is too short">
              Fit all {photoCount} photos
            </button>
          )}
        </div>
        {hasSong && (
          <button
            className="fade"
            role="switch"
            aria-checked={fade.on}
            aria-label={fade.on ? `Fade out over ${fade.secs.toFixed(1)} seconds. Drag to change, click to turn off.` : "No fade out. Click to turn on."}
            title="Drag left or right to set how long the ending fades. Click to turn it on or off."
            onPointerDown={fadeDown}
            onPointerMove={fadeMove}
            onPointerUp={fadeUp}
            onPointerCancel={() => (fadePress.current = null)}
            onKeyDown={fadeKey}
            onClick={(e) => {
              // Keyboard only: a pointer's click is handled on release, where a drag can be told apart.
              if (e.detail === 0) props.onFade({ on: !fade.on, secs: fade.secs });
            }}
          >
            <svg viewBox="0 0 18 12" width="18" height="12" aria-hidden="true">
              <path d="M1 1h4l12 10H1z" fill={fade.on ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
            </svg>
            {fade.on ? (
              <>
                Fade out <b>{fade.secs.toFixed(1)}s</b>
              </>
            ) : (
              "No fade"
            )}
          </button>
        )}
        {props.hints}
      </div>
    </div>
  );
});
