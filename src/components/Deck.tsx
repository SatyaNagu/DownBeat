import { useEffect, useState } from "react";
import type { Project } from "../store/projects";

/** Said once, the first time there is a project to go back to. */
const TOLD = "downbeat:deck-told";
const NOTE_MS = 7000;
/** How wide a print is, by the shape of its video, and how far each one shows past the one on it. In step with the styles. */
const WIDE: Record<string, number> = { wide: 46, square: 33, tall: 24 };
const STEP = 10;
/** The empty print shows more of itself, enough for its plus to be read. */
const STEP_EMPTY = 22;

// A cover's picture keeps one address for as long as the picture itself is kept.
const addresses = new WeakMap<Blob, string>();
function addressOf(blob?: Blob) {
  if (!blob) return undefined;
  let url = addresses.get(blob);
  if (!url) {
    url = URL.createObjectURL(blob);
    addresses.set(blob, url);
  }
  return url;
}

/**
 * The way to every project, as what it leads to: the projects themselves, as small prints lying
 * one on another, the open one on top. Under the pointer they spread out. With room for one more,
 * an empty print waits at the back.
 */
export function Deck({ projects, current, name, shape, onOpen }: { projects: Project[]; current: string; name: string; /** The shape of the video on the stage right now. */ shape: string; onOpen(): void }) {
  const open = projects.find((p) => p.id === current);
  const rest = projects.filter((p) => p.id !== current);
  const prints: (Project | null)[] = [open ?? null, ...rest].slice(0, 3);
  if (open && prints.length < 3) prints.push(null);

  // Each print lies a step to the left of the one on it, however narrow it is, so none is hidden.
  // The open project and the empty print follow the stage at once, not the copy last saved.
  const shapes = prints.map((p) => (p && p !== open ? p.cover.shape : shape));
  const shifts: number[] = [];
  shapes.forEach((shape, i) => {
    if (i === 0) return void shifts.push(0);
    const before = WIDE[shapes[i - 1]] ?? WIDE.wide;
    shifts.push(shifts[i - 1] + Math.max(6, before - (WIDE[shape] ?? WIDE.wide) + (prints[i] ? STEP : STEP_EMPTY)));
  });
  const room = Math.max(...shapes.map((shape, i) => (WIDE[shape] ?? WIDE.wide) + shifts[i])) + 8;

  const [note, setNote] = useState(() => {
    try {
      return !localStorage.getItem(TOLD);
    } catch {
      return false;
    }
  });
  useEffect(() => {
    if (!note) return;
    try {
      localStorage.setItem(TOLD, "1");
    } catch {
      // Nowhere to remember it: it is said again next time, which is better than never.
    }
    const id = window.setTimeout(() => setNote(false), NOTE_MS);
    return () => window.clearTimeout(id);
  }, [note]);

  const count = projects.length === 1 ? "1 project" : `${projects.length} projects`;
  return (
    <button
      className="deck press"
      onClick={() => {
        setNote(false);
        onOpen();
      }}
      title="See every project, or start a new one"
      aria-label={`Projects. ${name} is open. ${count} kept.`}
    >
      <span className="deck-prints" aria-hidden="true" style={{ width: room }}>
        {prints.map((p, i) => {
          const url = addressOf(p?.cover.thumbs[0]);
          return (
            <i
              key={p?.id ?? "new"}
              className="print"
              data-shape={shapes[i]}
              data-new={p ? undefined : ""}
              style={{ "--i": i, "--x": `${shifts[i]}px`, zIndex: 3 - i, backgroundColor: p?.cover.color, backgroundImage: url ? `url(${url})` : undefined } as React.CSSProperties}
            />
          );
        })}
      </span>
      <span className="deck-words">
        <b>{name}</b>
        <small>{count}</small>
      </span>
      {note && <span className="deck-note">Saved by itself. Every project is kept here.</span>}
    </button>
  );
}
