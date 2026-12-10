import { useEffect, useMemo, useRef, useState } from "react";
import type { Project, Shape } from "../store/projects";

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
/** How long the bin has to be held before a project is deleted. */
const HOLD_MS = 1000;

type Props = {
  projects: Project[];
  /** The project that is open, if it has been saved. */
  current: string | null;
  /** The project being opened: its photos are still being read. */
  opening: string | null;
  /** The shape a new project starts in. */
  shape: Shape;
  onOpen(id: string): void;
  onNew(): void;
  onDelete(id: string): void;
  onRename(id: string, name: string): void;
  onClose(): void;
};

/** One project as a small stage, in the shape of its own video. Pointed at, it plays its photos at its own tempo. */
function Cover({ project, now, opening, onOpen, onDelete, onRename }: { project: Project; now: boolean; opening: boolean; onOpen(): void; onDelete(): void; onRename(name: string): void }) {
  const { cover } = project;
  const urls = useMemo(() => cover.thumbs.map((b) => URL.createObjectURL(b)), [cover.thumbs]);
  useEffect(() => () => urls.forEach((u) => URL.revokeObjectURL(u)), [urls]);

  const [at, setAt] = useState(0);
  const [live, setLive] = useState(false);
  useEffect(() => {
    if (!live || urls.length < 2) return;
    // One photo a beat, at the song's own tempo, kept inside what the eye can follow.
    const beat = 60000 / Math.min(170, Math.max(70, cover.bpm || 110));
    const id = window.setInterval(() => setAt((i) => (i + 1) % urls.length), beat);
    return () => {
      window.clearInterval(id);
      setAt(0);
    };
  }, [live, urls.length, cover.bpm]);

  // Deleting takes a deliberate act: the bin is held until its ring closes.
  const [holding, setHolding] = useState(false);
  const timer = useRef(0);
  const hold = () => {
    setHolding(true);
    timer.current = window.setTimeout(() => {
      setHolding(false);
      onDelete();
    }, HOLD_MS);
  };
  const letGo = () => {
    window.clearTimeout(timer.current);
    setHolding(false);
  };
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const [name, setName] = useState(project.name);
  useEffect(() => setName(project.name), [project.name]);
  const facts = [cover.photos === 1 ? "1 photo" : `${cover.photos} photos`, cover.secs > 0 ? clock(cover.secs) : "no song yet"].join(", ");

  return (
    <div className="cover" data-shape={cover.shape} data-now={now || undefined} data-opening={opening || undefined} style={{ "--c": cover.color } as React.CSSProperties}>
      <button
        className="cover-pic press"
        aria-label={now ? `${project.name}, open now. Go back to it.` : `Open ${project.name}`}
        onClick={onOpen}
        onPointerEnter={() => setLive(true)}
        onPointerLeave={() => setLive(false)}
        onFocus={() => setLive(true)}
        onBlur={() => setLive(false)}
      >
        {urls.length ? <img key={at} src={urls[at]} alt="" draggable={false} data-hit={live || undefined} /> : <i className="cover-blank" />}
        {now && <span className="cover-tag">Open now</span>}
        {opening && <span className="cover-tag">Opening</span>}
      </button>
      <button
        className="cover-bin"
        data-holding={holding || undefined}
        aria-label={`Delete ${project.name}. Hold to delete.`}
        title="Hold to delete"
        style={{ "--hold": `${HOLD_MS}ms` } as React.CSSProperties}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          hold();
        }}
        onPointerUp={letGo}
        onPointerCancel={letGo}
        onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && !e.repeat && hold()}
        onKeyUp={letGo}
        onBlur={letGo}
      >
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
          <circle className="bin-ring" cx="12" cy="12" r="10.5" pathLength="1" />
          <path d="M8 8.5h8M10.2 8.5V7.2h3.6v1.3M9 8.5l.5 8h5l.5-8" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      <input
        className="cover-name"
        value={name}
        aria-label="Project name"
        spellCheck={false}
        maxLength={60}
        onChange={(e) => setName(e.target.value)}
        onBlur={() => {
          const clean = name.trim();
          if (clean && clean !== project.name) onRename(clean);
          else setName(project.name);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
          else if (e.key === "Escape") {
            setName(project.name);
            e.stopPropagation();
            requestAnimationFrame(() => (e.target as HTMLInputElement).blur());
          }
        }}
      />
      <span className="cover-facts">{facts}</span>
    </div>
  );
}

/**
 * Every project on one wall, each a small stage in its own video's shape, lit by its own
 * photos. The first stage is dark: it is the next project, waiting.
 */
export function Shelf({ projects, current, opening, shape, onOpen, onNew, onDelete, onRename, onClose }: Props) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement) return;
      if (e.key === "Escape") onClose();
      else if (e.key === "n" || e.key === "N") onNew();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onClose, onNew]);

  return (
    <div
      className="shelf"
      role="dialog"
      aria-label="Projects"
      onPointerDown={(e) => {
        // A press on the wall itself, between the stages, goes back.
        if (e.target === e.currentTarget || (e.target as HTMLElement).classList.contains("wall")) onClose();
      }}
    >
      <div className="wall">
        <div className="cover cover-new" data-shape={shape}>
          <button className="cover-pic press" onClick={onNew} aria-label="New project">
            <svg viewBox="0 0 100 180" aria-hidden="true">
              <rect x="78" y="4" width="22" height="134" rx="11" />
              <circle cx="50" cy="126" r="50" />
            </svg>
          </button>
          <span className="cover-title">New project</span>
          <span className="cover-facts">
            <kbd>N</kbd> An empty stage
          </span>
        </div>
        {projects.map((p) => (
          <Cover
            key={p.id}
            project={p}
            now={p.id === current && !opening}
            opening={p.id === opening}
            onOpen={() => (p.id === current ? onClose() : onOpen(p.id))}
            onDelete={() => onDelete(p.id)}
            onRename={(name) => onRename(p.id, name)}
          />
        ))}
      </div>
    </div>
  );
}
