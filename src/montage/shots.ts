import { backdrop, bloomOf, type Photo } from "../media/photos";
import { NO_GRADE, bake, filmOf, gradeIsOff, lookKey, type Film, type Grade } from "./films";
import type { Shot } from "./render";

/** The film a photo is on right now: none when it has none, or when its film is switched off. */
export const filmFor = (photo: Photo): Film | null => (photo.filmOn === false ? null : filmOf(photo.film));

/** A number that belongs to one photo, so its light leak is its own, and the same every time the project is opened. */
export function seedOf(photo: Photo) {
  let n = photo.file?.size ?? 0;
  for (let i = 0; i < photo.name.length; i++) n = (n * 31 + photo.name.charCodeAt(i)) % 100003;
  return n;
}

// Photos already baked, most recently used last. A baked photo is a full copy, so only so many are kept.
const baked = new Map<string, Shot>();
const KEEP = 48;

const keyOf = (photo: Photo, film: Film | null, grade: Grade) => `${photo.id}|${lookKey(film, grade)}`;

/**
 * The photo as the montage draws it: on its film, under the video's grade. A photo with
 * neither is drawn as it is. `plain` asks for the photo as it was shot, whatever is set.
 */
export function shotOf(photo: Photo, grade: Grade, plain = false): Shot {
  const film = plain ? null : filmFor(photo);
  const g = plain ? NO_GRADE : grade;
  if (!film && gradeIsOff(g)) return photo;
  const key = keyOf(photo, film, g);
  const known = baked.get(key);
  if (known) {
    baked.delete(key);
    baked.set(key, known);
    return known;
  }
  const img = bake(photo.img, film, g, { seed: seedOf(photo), date: photo.file?.lastModified });
  const shot: Shot = { img, back: backdrop(img), bloom: bloomOf(img), grain: film?.grain, dust: film?.dust };
  baked.set(key, shot);
  if (baked.size > KEEP) baked.delete(baked.keys().next().value as string);
  return shot;
}

/** Whether `shotOf` would have to bake this photo first. Used to bake the next photo before its cut. */
export function needsBaking(photo: Photo, grade: Grade) {
  const film = filmFor(photo);
  return (!!film || !gradeIsOff(grade)) && !baked.has(keyOf(photo, film, grade));
}

// Small copies for the timeline, by photo and film. They are a few kilobytes each.
const strips = new Map<string, string>();
const STRIPS_KEPT = 400;
const STRIP_SIDE = 220;

/**
 * The photo as its strip on the timeline shows it: small, and on its film while the film is on,
 * so the timeline and the stage agree. The video's grade is not on it: that belongs to the whole video.
 */
export function stripOf(photo: Photo): string {
  const film = filmFor(photo);
  if (!film) return photo.thumb;
  const key = `${photo.id}|${film.key}`;
  const known = strips.get(key);
  if (known) return known;
  const k = STRIP_SIDE / Math.max(photo.img.width, photo.img.height, 1);
  const small = document.createElement("canvas");
  small.width = Math.max(1, Math.round(photo.img.width * k));
  small.height = Math.max(1, Math.round(photo.img.height * k));
  const g = small.getContext("2d")!;
  g.imageSmoothingQuality = "high";
  g.drawImage(photo.img, 0, 0, small.width, small.height);
  const url = bake(small, film, NO_GRADE, { seed: seedOf(photo), date: photo.file?.lastModified }).toDataURL("image/jpeg", 0.8);
  strips.set(key, url);
  if (strips.size > STRIPS_KEPT) strips.delete(strips.keys().next().value as string);
  return url;
}
