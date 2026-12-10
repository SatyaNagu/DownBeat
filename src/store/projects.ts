/*
 * Projects, kept on this computer. A project is its settings, its photos and its song.
 * Everything lives in the browser's own database: nothing is sent anywhere.
 */
import type { Analysis } from "../audio/analyze";
import type { DeskState } from "../components/Desk";
import type { Out } from "../components/Output";
import type { Fade } from "../components/Timeline";
import type { Length, Pace } from "../montage/plan";

export type Shape = "wide" | "square" | "tall";

export type SavedPhoto = { key: string; name: string; film?: string | null; filmOn?: boolean };

export type Settings = { pace: Pace; frame: Shape; fade: Fade; length: Length; start: number; desk: DeskState; out: Out };

/** What the project browser shows without opening the project. */
export type Cover = { shape: Shape; color: string; thumbs: Blob[]; bpm: number; photos: number; secs: number };

export type Project = {
  id: string;
  name: string;
  /** True once the name was typed by hand. Until then the project is named after its song. */
  named: boolean;
  created: number;
  opened: number;
  edited: number;
  settings: Settings;
  photos: SavedPhoto[];
  song: { key: string; name: string; analysis: Analysis } | null;
  cover: Cover;
};

const LAST = "downbeat:last";
let db: Promise<IDBDatabase> | null = null;

function open() {
  db ??= new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open("downbeat", 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore("projects", { keyPath: "id" });
      // Photos and songs, each under "<project>/<name>".
      req.result.createObjectStore("files");
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return db;
}

async function run<T>(store: "projects" | "files", mode: IDBTransactionMode, work: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const base = await open();
  return new Promise<T>((resolve, reject) => {
    const tx = base.transaction(store, mode);
    const req = work(tx.objectStore(store));
    tx.oncomplete = () => resolve(req.result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

/** Every project, the one opened last first. */
export async function listProjects(): Promise<Project[]> {
  const all = await run<Project[]>("projects", "readonly", (s) => s.getAll());
  return all.sort((a, b) => b.opened - a.opened);
}
export const getProject = (id: string) => run<Project | undefined>("projects", "readonly", (s) => s.get(id));
export const putProject = (project: Project) => run("projects", "readwrite", (s) => s.put(project));

export const putFile = (key: string, file: Blob) => run("files", "readwrite", (s) => s.put(file, key));
export const getFile = (key: string) => run<Blob | undefined>("files", "readonly", (s) => s.get(key));
export const deleteFile = (key: string) => run("files", "readwrite", (s) => s.delete(key));

/** The project and every file of its own. */
export async function deleteProject(id: string) {
  await run("files", "readwrite", (s) => s.delete(IDBKeyRange.bound(`${id}/`, `${id}/\uffff`)));
  await run("projects", "readwrite", (s) => s.delete(id));
}

export const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

/** The project to open when the app starts. */
export const lastOpened = () => localStorage.getItem(LAST);
export const rememberOpened = (id: string | null) => (id ? localStorage.setItem(LAST, id) : localStorage.removeItem(LAST));

/** Asks the browser not to clear these projects when the disk runs low. It may say no; nothing depends on the answer. */
export function keepForGood() {
  void navigator.storage?.persist?.().catch(() => false);
}
