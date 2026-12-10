import { useEffect, useMemo, useRef } from "react";
import type { Photo } from "../media/photos";
import { FILMS, NO_GRADE, bake, filmOf, type Film } from "../montage/films";
import { seedOf } from "../montage/shots";
import { Eye } from "./Desk";

type Props = {
  photo: Photo;
  /** The photo's place in the list, from 0. */
  index: number;
  /** How many photos there are. */
  count: number;
  /** Whether any other photo has a film. */
  others: boolean;
  onPick(film: string | null): void;
  /** The photo's film goes off or comes back, and the stage shows the difference. */
  onEye(): void;
  /** Put this photo's film (or none) on every photo. */
  onAll(film: string | null): void;
};

/** One frame of the shelf: the photo itself, as this film would shoot it. */
function Frame({ small, film, seed, date }: { small: HTMLCanvasElement; film: Film | null; seed: number; date?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const shot = film ? bake(small, film, NO_GRADE, { seed, date }) : small;
    const g = cv.getContext("2d")!;
    // Filling the frame, cut evenly from the middle.
    const k = Math.max(cv.width / shot.width, cv.height / shot.height);
    g.drawImage(shot, (cv.width - shot.width * k) / 2, (cv.height - shot.height * k) / 2, shot.width * k, shot.height * k);
  }, [small, film, seed, date]);
  return <canvas ref={ref} width={144} height={96} />;
}

/**
 * The films a photo can be put on, shown as that very photo shot on each one. It lies under
 * the photos while one is picked, pointing at it, and the stage stays clear to show the result.
 */
export function FilmShelf({ photo, index, count, others, onPick, onEye, onAll }: Props) {
  const film = filmOf(photo.film);
  const showing = photo.filmOn !== false;
  // A small copy of the photo, made once, that every frame bakes from.
  const small = useMemo(() => {
    const k = 168 / Math.max(photo.img.width, photo.img.height);
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(photo.img.width * k));
    c.height = Math.max(1, Math.round(photo.img.height * k));
    const g = c.getContext("2d")!;
    g.imageSmoothingQuality = "high";
    g.drawImage(photo.img, 0, 0, c.width, c.height);
    return c;
  }, [photo.img]);
  const seed = seedOf(photo);
  const date = photo.file?.lastModified;

  return (
    <div className="films" role="group" aria-label={`Film for photo ${index + 1}`}>
      <div className="films-head">
        <span>Photo {index + 1}</span>
        <b>{film ? film.name : "As shot"}</b>
        {film && (
          <button
            className="chan-eye press"
            aria-pressed={showing}
            aria-label={showing ? `See this photo without ${film.name}` : `Bring ${film.name} back`}
            title={showing ? `See this photo without ${film.name}` : `Bring ${film.name} back`}
            onClick={onEye}
          >
            <Eye open={showing} />
          </button>
        )}
      </div>
      <div className="films-body">
        <div className="films-row">
        <button className="film press" aria-pressed={!film} title="The photo as it was shot, with no film" onClick={() => onPick(null)}>
          <Frame small={small} film={null} seed={seed} date={date} />
          <span>As shot</span>
        </button>
        {FILMS.map((f) => (
          <button key={f.key} className="film press" aria-pressed={film?.key === f.key} style={{ "--tint": f.tint } as React.CSSProperties} onClick={() => onPick(f.key)}>
            <Frame small={small} film={f} seed={seed} date={date} />
            <span>{f.name}</span>
          </button>
        ))}
        </div>
        {/* Only when there is something to carry over: this film to the rest, or the rest back to plain */}
        {count > 1 && (film || others) && (
          <button className="films-all press" onClick={() => onAll(film ? film.key : null)}>
            {film ? `On all ${count} photos` : "Clear every film"}
          </button>
        )}
      </div>
    </div>
  );
}
