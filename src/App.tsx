import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { demoAnalysis, type Analysis } from "./audio/analyze";
import { Player } from "./audio/player";
import { CHANNELS, DESK_AT_FIRST, Desk, Eye, heard, type ChannelKey, type DeskState } from "./components/Desk";
import { FilmShelf } from "./components/FilmShelf";
import { OUT_AT_FIRST, Output, RATES, SHAPES, SIZES, frameSize, sizeName, type FrameKey, type Out } from "./components/Output";
import { Deck } from "./components/Deck";
import { Shelf } from "./components/Shelf";
import { Timeline, type Fade, type TimelineHandle } from "./components/Timeline";
import { byName, demoPhotos, loadPhoto, releasePhoto, type Photo } from "./media/photos";
import { exportMontage, videoBitrate } from "./montage/export";
import { buildPlan, paceLabel, resolveRange, roomFor, type Length, type Pace } from "./montage/plan";
import { NO_GRADE, filmOf, type Grade } from "./montage/films";
import { segmentAt } from "./montage/plan";
import { drawFrame, type Look } from "./montage/render";
import { needsBaking, shotOf } from "./montage/shots";
import { deleteFile, deleteProject, getFile, getProject, keepForGood, lastOpened, listProjects, newId, putFile, putProject, rememberOpened, type Project } from "./store/projects";

/** Everything the stage needs to draw the video one way: with an edit, or without it. */
type Scene = { look: Look; grade: Grade; shots: Photo[]; plain: boolean };
/** How long an edit takes to sweep across the stage when its eye is pressed. */
const WIPE_MS = 620;

type Song = { name: string; buffer: AudioBuffer; analysis: Analysis; /** Where the song's file is kept, once it is. */ key?: string };
/** The project on the stage. It is written down once it holds a photo or a song. */
type Open = { id: string; name: string; named: boolean; created: number; opened: number };
const blank = (): Open => ({ id: newId(), name: "", named: false, created: Date.now(), opened: Date.now() });

const PACES: { key: Pace; name: string }[] = [
  { key: "beat", name: "On the beat" },
  { key: "free", name: "Free" },
];

const AUDIO = /\.(mp3|wav|m4a|aac|flac|ogg|oga|opus|weba)$/i;
const IMAGE = /\.(jpe?g|png|webp|gif|bmp|avif)$/i;
const isAudio = (f: File) => f.type.startsWith("audio/") || AUDIO.test(f.name);
const isImage = (f: File) => (f.type.startsWith("image/") && !/hei[cf]/i.test(f.type)) || IMAGE.test(f.name);

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

// The choices worth keeping between visits. Photos and the song are not kept: they stay in memory only.
type Saved = { pace: Pace; frame: FrameKey; fade: Fade; desk: DeskState; length: Length; out: Out };
const KEY = "downbeat:v1";
function saved(): Partial<Saved> & { bloom?: boolean } {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<Saved> & { bloom?: boolean };
  } catch {
    return {};
  }
}

/** The size and frame rate as they were saved, if they are ones the pad still has. */
function outFrom(was: Partial<Out> | undefined): Out {
  return {
    size: SIZES.some((s) => s.size === was?.size) ? was!.size! : OUT_AT_FIRST.size,
    fps: RATES.includes(was?.fps as number) ? was!.fps! : OUT_AT_FIRST.fps,
  };
}

/** The desk as it was saved. Anything missing, or saved before the desk existed, starts where a new one does. */
function deskFrom(was: Partial<Saved> & { bloom?: boolean }): DeskState {
  const desk = structuredClone(DESK_AT_FIRST);
  for (const { key } of CHANNELS) {
    const c = was.desk?.[key];
    if (c && typeof c.v === "number") desk[key] = { on: c.on !== false, v: Math.min(1, Math.max(-1, c.v)) };
  }
  // Bloom used to be a switch.
  if (!was.desk && was.bloom === false) desk.bloom.on = false;
  return desk;
}

function findBeat(buffer: AudioBuffer): Promise<Analysis> {
  const mono = new Float32Array(buffer.length);
  for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
    const data = buffer.getChannelData(ch);
    for (let i = 0; i < mono.length; i++) mono[i] += data[i] / buffer.numberOfChannels;
  }
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("./audio/analyze.worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = (e) => {
      resolve(e.data);
      worker.terminate();
    };
    worker.onerror = (e) => {
      reject(e);
      worker.terminate();
    };
    worker.postMessage({ mono, sampleRate: buffer.sampleRate }, [mono.buffer]);
  });
}

/** On the beat: ticks where the music hits, some close, some far. Free: ticks evenly spaced. */
function PaceGlyph({ pace }: { pace: Pace }) {
  const ticks = pace === "beat" ? [1, 0, 0, 1, 1, 0, 1, 0, 0, 1] : [1, 0, 0, 1, 0, 0, 1, 0, 0, 1];
  return (
    <span className="pace-glyph" data-even={pace === "free" || undefined}>
      {ticks.map((on, i) => (
        <i key={i} data-on={on ? "" : undefined} />
      ))}
    </span>
  );
}

export default function App() {
  const initial = useMemo(saved, []);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [song, setSong] = useState<Song | null>(null);
  const [listening, setListening] = useState(false);
  // Anything saved by an earlier version (a number of beats, "auto") follows the beat.
  const [pace, setPace] = useState<Pace>(initial.pace === "free" ? "free" : "beat");
  const [frame, setFrame] = useState<FrameKey>(initial.frame ?? "wide");
  const [fade, setFade] = useState<Fade>(initial.fade ?? { on: true, secs: 1 });
  const [desk, setDesk] = useState<DeskState>(() => deskFrom(initial));
  const [out, setOut] = useState<Out>(() => outFrom(initial.out));
  // What the last press changed, said on the stage for a moment.
  const [said, setSaid] = useState<{ text: string; n: number } | null>(null);
  // Where in the song the montage starts, and how long it runs.
  const [start, setStart] = useState(0);
  const [length, setLength] = useState<Length>(initial.length && initial.length.kind !== "custom" ? initial.length : { kind: "fit" });
  const [playing, setPlaying] = useState(false);
  const [selected, setSelected] = useState<number | null>(null);
  const [rendering, setRendering] = useState<number | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const [box, setBox] = useState({ w: 0, h: 0 });
  // Projects: the one on the stage, every one that is kept, and the wall that shows them.
  const [project, setProject] = useState<Open>(blank);
  const [projects, setProjects] = useState<Project[]>([]);
  const [shelf, setShelf] = useState(false);
  const [opening, setOpening] = useState<{ id: string; name: string } | null>(null);
  const projectRef = useRef(project);
  projectRef.current = project;
  const photosRef = useRef(photos);
  photosRef.current = photos;

  const demo = useMemo(() => ({ photos: demoPhotos(), analysis: demoAnalysis() }), []);
  const player = useRef<Player>(null!);
  if (!player.current) player.current = new Player();

  const shots = photos.length ? photos : demo.photos;
  const analysis = song?.analysis ?? demo.analysis;
  const [t0, t1] = useMemo(
    () => (song ? resolveRange(analysis, pace, shots.length, start, length) : ([0, analysis.duration] as [number, number])),
    [song, analysis, pace, shots.length, start, length],
  );
  const plan = useMemo(() => buildPlan(analysis, t0, t1, pace, shots.length), [analysis, t0, t1, pace, shots.length]);
  const look: Look = useMemo(
    () => ({ fade: song && fade.on ? Math.min(fade.secs, t1 - t0) : 0, bloom: heard(desk.bloom), slide: heard(desk.slide) }),
    [song, fade, desk.bloom, desk.slide, t0, t1],
  );
  const grade: Grade = useMemo(
    () => ({ light: heard(desk.light), contrast: heard(desk.contrast), warmth: heard(desk.warmth), colour: heard(desk.colour) }),
    [desk.light, desk.contrast, desk.warmth, desk.colour],
  );
  // The whole video as it was before any edit: held on the stage's own eye.
  const [bare, setBare] = useState(false);
  const scene: Scene = useMemo(
    () => (bare ? { look: { fade: look.fade, bloom: 0, slide: 0 }, grade: NO_GRADE, shots, plain: true } : { look, grade, shots, plain: false }),
    [bare, look, grade, shots],
  );
  /** Whether anything on the desk or any film is changing the video right now. */
  const edited =
    CHANNELS.some((c) => desk[c.key].on && desk[c.key].v !== 0) || photos.some((p) => filmOf(p.film) && p.filmOn !== false);
  useEffect(() => {
    if (!edited) setBare(false);
  }, [edited]);
  const ready = !!song && photos.length > 0;

  const appRef = useRef<HTMLDivElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const ambientRef = useRef<HTMLCanvasElement>(null);
  const ringRef = useRef<SVGCircleElement>(null);
  const timelineRef = useRef<TimelineHandle>(null);
  const timeRef = useRef<HTMLSpanElement>(null);
  const photoPick = useRef<HTMLInputElement>(null);
  const songPick = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const live = useRef({
    plan,
    scene,
    t0,
    t1,
    song: !!song,
    renderT: null as number | null,
    /** The video as it was before the last press of an eye, while the change sweeps across. */
    wipe: null as { from: Scene; since: number } | null,
    /** A cut being played once more while paused, so a change to how photos arrive can be seen. */
    again: null as { at: number; since: number } | null,
    /** The photo being worked on, by its place in the list. */
    picked: null as number | null,
  });
  live.current.plan = plan;
  live.current.scene = scene;
  live.current.t0 = t0;
  live.current.t1 = t1;
  live.current.song = !!song;

  useEffect(() => {
    localStorage.setItem(KEY, JSON.stringify({ pace, frame, fade, desk, length, out } satisfies Saved));
  }, [pace, frame, fade, desk, length, out]);

  // ----- Clock -----
  useEffect(() => {
    const p = player.current;
    p.setBuffer(song?.buffer ?? null);
    setPlaying(false);
    // With no song there is nothing to press play on: the stand-in beat just runs.
    if (!song && !matchMedia("(prefers-reduced-motion: reduce)").matches) void p.play();
  }, [song]);
  useEffect(() => {
    player.current.setRange(t0, t1);
  }, [t0, t1]);
  useEffect(() => {
    player.current.setFade(look.fade);
  }, [look.fade]);

  // ----- Draw loop: the stage, the timeline and the glow all follow the one clock -----
  useEffect(() => {
    let raf = 0;
    let shown = "";
    let room: CanvasRenderingContext2D | null = null;
    const paint = () => {
      const L = live.current;
      const now = performance.now();
      let t = L.renderT ?? player.current.tick();
      if (L.again && L.renderT === null) {
        const dt = (now - L.again.since) / 1000;
        if (dt > 1.25 || player.current.playing) L.again = null;
        // A moment of the photo before, then the cut.
        else t = Math.min(L.t1 - 0.001, Math.max(L.t0, L.again.at - 0.14 + dt));
      }
      // A photo being worked on is shown arrived and still, not halfway through its entrance.
      let seen = t;
      if (L.picked !== null && !L.again && L.renderT === null) {
        const seg = segmentAt(L.plan, t);
        if (seg.photo === L.picked) seen = Math.max(t, Math.min(seg.end - 0.02, seg.start + 0.9));
      }
      const cv = canvasRef.current;
      let color = "#b4a5ff";
      if (cv && cv.width > 1) {
        const g = cv.getContext("2d")!;
        const draw = (sc: Scene) => drawFrame(g, cv.width, cv.height, seen, L.plan, (i) => shotOf(sc.shots[i] ?? sc.shots[0], sc.grade, sc.plain), sc.look);
        let info: ReturnType<typeof draw>;
        const wipe = L.wipe;
        const swept = wipe ? (now - wipe.since) / WIPE_MS : 1;
        if (wipe && swept < 1) {
          // The video as it was, and over it, from the left, the video as it is now. A bright line marks where one meets the other.
          draw(wipe.from);
          const x = Math.round((1 - Math.pow(1 - swept, 3)) * cv.width);
          g.save();
          g.beginPath();
          g.rect(0, 0, x, cv.height);
          g.clip();
          info = draw(L.scene);
          g.restore();
          g.setTransform(1, 0, 0, 1, 0, 0);
          const line = Math.max(2, Math.round(cv.height / 260));
          g.fillStyle = "rgba(255, 255, 255, 0.92)";
          g.shadowColor = "rgba(255, 255, 255, 0.8)";
          g.shadowBlur = line * 5;
          g.fillRect(x - line / 2, 0, line, cv.height);
          g.shadowBlur = 0;
          g.shadowColor = "transparent";
        } else {
          L.wipe = null;
          info = draw(L.scene);
          // The photo after this one is baked now, so its cut lands on time.
          const next = L.plan.segs[info.seg.n + 1];
          const coming = next && L.scene.shots[next.photo];
          if (coming && needsBaking(coming, L.scene.grade)) shotOf(coming, L.scene.grade);
        }
        color = (L.scene.shots[info.seg.photo] ?? L.scene.shots[0]).color;
        const el = appRef.current;
        if (el) {
          el.style.setProperty("--kick", info.kick.toFixed(3));
          if (color !== shown) {
            el.style.setProperty("--glow", color);
            shown = color;
          }
        }
        // The room's light: the picture, a few dozen pixels wide, laid over the last so it glides instead of snapping.
        const amb = ambientRef.current;
        if (amb) {
          room ??= amb.getContext("2d");
          if (room) {
            room.globalAlpha = 0.14;
            room.filter = "blur(2px)";
            room.drawImage(cv, -4, -3, amb.width + 8, amb.height + 6);
          }
        }
      }
      if (ringRef.current) ringRef.current.style.strokeDashoffset = (1 - Math.min(1, Math.max(0, (t - L.t0) / Math.max(0.001, L.t1 - L.t0)))).toFixed(4);
      timelineRef.current?.frame(t, color);
      if (timeRef.current) timeRef.current.textContent = L.song ? clock(Math.max(0, t - L.t0)) : "0:00";
    };
    const tick = () => {
      try {
        paint();
      } catch {
        // One frame that cannot be drawn must not stop the ones after it.
        canvasRef.current?.getContext("2d")?.reset?.();
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  // ----- The stage takes the shape of the video and as much room as there is -----
  useLayoutEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const measure = () => {
      const fa = SHAPES[frame].ratio;
      let w = el.clientWidth;
      let h = w / fa;
      if (h > el.clientHeight) {
        h = el.clientHeight;
        w = h * fa;
      }
      setBox({ w: Math.floor(w), h: Math.floor(h) });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [frame]);
  const scale = Math.min(2, window.devicePixelRatio || 1, 1600 / Math.max(1, box.w));

  // Changing the shape rearranges the whole screen, so the browser animates the move where it can.
  /** Makes a change to the screen that moves things, so the eye can follow where they went. */
  const moves = useRef(0);
  const morph = useCallback((change: () => void, kind?: string) => {
    type Moving = { ready?: Promise<unknown>; finished?: Promise<unknown> };
    const doc = document as Document & { startViewTransition?: (change: () => void) => Moving };
    if (!doc.startViewTransition || matchMedia("(prefers-reduced-motion: reduce)").matches) return flushSync(change);
    // The kind of move is on the page while it lasts, for the styles that pace it.
    const root = document.documentElement;
    const mine = ++moves.current;
    if (kind) root.dataset.move = kind;
    else delete root.dataset.move;
    const moving = doc.startViewTransition(() => flushSync(change));
    const done = () => {
      if (moves.current === mine) delete root.dataset.move;
    };
    // Another change mid-move cuts this one short, which is fine.
    moving.ready?.catch(() => {});
    moving.finished?.then(done, done);
  }, []);
  const pickFrame = (k: FrameKey) => {
    if (k !== frame) morph(() => setFrame(k), "shape");
  };

  // ----- Files in -----
  const say = useCallback((text: string) => {
    setToast(text);
    window.clearTimeout((say as { timer?: number }).timer);
    (say as { timer?: number }).timer = window.setTimeout(() => setToast(null), 5200);
  }, []);

  const ingest = useCallback(
    async (files: File[]) => {
      // Said once, not once for every photo.
      let told = false;
      const full = () => {
        if (!told) say("This computer has no room left to keep the project. It still works until you close it.");
        told = true;
      };
      const images = files.filter(isImage).sort(byName);
      const songs = files.filter((f) => !isImage(f) && isAudio(f));
      let unread = files.length - images.length - songs.length;

      for (let i = 0; i < images.length; i += 6) {
        const batch = await Promise.all(images.slice(i, i + 6).map((f) => loadPhoto(f).catch(() => null)));
        const good = batch.filter((p): p is Photo => !!p);
        unread += batch.length - good.length;
        for (const p of good) {
          p.saved = `${projectRef.current.id}/${newId()}`;
          void putFile(p.saved, p.file!).catch(full);
        }
        if (good.length) setPhotos((prev) => [...prev, ...good]);
      }

      const file = songs[songs.length - 1];
      if (file) {
        setListening(true);
        try {
          const buffer = await player.current.context().decodeAudioData(await file.arrayBuffer());
          const found = await findBeat(buffer);
          setStart(0);
          setLength((l) => (l.kind === "custom" ? { kind: "fit" } : l));
          const key = `${projectRef.current.id}/song`;
          void putFile(key, file).catch(full);
          setSong({ name: file.name.replace(/\.[^.]+$/, ""), buffer, analysis: found, key });
        } catch {
          say(`${file.name} could not be read as a song. MP3, WAV, M4A and FLAC work.`);
        }
        setListening(false);
      }
      if (unread > 0) say(`${plural(unread, "file")} could not be read. Photos need to be JPG, PNG or WebP.`);
    },
    [say],
  );

  useEffect(() => {
    let depth = 0;
    const hasFiles = (e: DragEvent) => !!e.dataTransfer && Array.from(e.dataTransfer.types).includes("Files");
    const enter = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      depth++;
      setOver(true);
    };
    const leave = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      depth = Math.max(0, depth - 1);
      if (!depth) setOver(false);
    };
    const move = (e: DragEvent) => {
      if (hasFiles(e)) e.preventDefault();
    };
    const drop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth = 0;
      setOver(false);
      void ingest(Array.from(e.dataTransfer!.files));
    };
    window.addEventListener("dragenter", enter);
    window.addEventListener("dragleave", leave);
    window.addEventListener("dragover", move);
    window.addEventListener("drop", drop);
    return () => {
      window.removeEventListener("dragenter", enter);
      window.removeEventListener("dragleave", leave);
      window.removeEventListener("dragover", move);
      window.removeEventListener("drop", drop);
    };
  }, [ingest]);

  // ----- Actions -----
  const toggle = useCallback(async () => {
    const p = player.current;
    if (!song || rendering !== null) return;
    if (p.playing) {
      p.pause();
      setPlaying(false);
    } else {
      await p.play();
      setPlaying(true);
    }
  }, [song, rendering]);

  const swap = (a: number, b: number) => {
    setPhotos((prev) => {
      const next = prev.slice();
      [next[a], next[b]] = [next[b], next[a]];
      return next;
    });
    setSelected((s) => (s === a ? b : s === b ? a : s));
  };
  const remove = useCallback((i: number) => {
    setPhotos((prev) => {
      if (prev[i]) releasePhoto(prev[i]);
      if (prev[i]?.saved) void deleteFile(prev[i].saved).catch(() => {});
      return prev.filter((_, k) => k !== i);
    });
    setSelected(null);
  }, []);
  const shuffle = useCallback(() => {
    setSelected(null);
    setPhotos((prev) => {
      const next = prev.slice();
      for (let i = next.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [next[i], next[j]] = [next[j], next[i]];
      }
      return next;
    });
  }, []);

  // ----- Projects: kept as they are made, with no save button -----
  const record = useMemo(() => {
    if (!song && !photos.length) return null;
    return {
      ...project,
      name: project.named ? project.name : (song?.name ?? "Untitled"),
      settings: { pace, frame, fade, length, start, desk, out },
      photos: photos.filter((p) => p.saved).map((p) => ({ key: p.saved!, name: p.name, film: p.film ?? null, filmOn: p.filmOn !== false })),
      song: song?.key ? { key: song.key, name: song.name, analysis: song.analysis } : null,
      // What the wall of projects shows: the first photos, the colour of the first, the tempo.
      face: { shape: frame, color: photos[0]?.color ?? "#b4a5ff", bpm: song ? Math.round(song.analysis.bpm) : 0, photos: photos.length, secs: song ? t1 - t0 : 0 },
      thumbs: photos
        .filter((p) => p.saved)
        .slice(0, 8)
        .map((p) => ({ key: p.saved!, url: p.thumb })),
    };
  }, [project, song, photos, pace, frame, fade, length, start, desk, out, t0, t1]);
  const recordRef = useRef(record);
  recordRef.current = record;
  const unsaved = useRef(false);
  /** True while another project is being read in, so the half-open stage is not written over anything. */
  const busy = useRef(false);
  const smalls = useRef(new Map<string, Blob>());

  const write = useCallback(async (rec: NonNullable<typeof record>) => {
    const thumbs: Blob[] = [];
    for (const t of rec.thumbs) {
      let small = smalls.current.get(t.key);
      if (!small) {
        try {
          small = await (await fetch(t.url)).blob();
          smalls.current.set(t.key, small);
        } catch {
          continue;
        }
      }
      thumbs.push(small);
    }
    const { face, thumbs: _, ...rest } = rec;
    const whole: Project = { ...rest, edited: Date.now(), cover: { ...face, thumbs } };
    await putProject(whole);
    if (projectRef.current.id === whole.id) rememberOpened(whole.id);
    setProjects((list) => [whole, ...list.filter((p) => p.id !== whole.id)].sort((a, b) => b.opened - a.opened));
  }, []);
  /** Writes the project down now, if anything has changed since it was last written. */
  const flush = useCallback(async () => {
    if (!recordRef.current || !unsaved.current) return;
    unsaved.current = false;
    await write(recordRef.current).catch(() => {});
  }, [write]);
  useEffect(() => {
    if (!record || busy.current) return;
    unsaved.current = true;
    const id = window.setTimeout(() => void flush(), 600);
    return () => window.clearTimeout(id);
  }, [record, flush]);
  useEffect(() => {
    const hidden = () => document.visibilityState === "hidden" && void flush();
    document.addEventListener("visibilitychange", hidden);
    return () => document.removeEventListener("visibilitychange", hidden);
  }, [flush]);

  /** The stage, emptied for a project that does not exist yet. */
  const clearStage = () => {
    setPlaying(false);
    setSelected(null);
    setPhotos([]);
    setSong(null);
    setStart(0);
    setLength({ kind: "fit" });
    setDesk(structuredClone(DESK_AT_FIRST));
    setFade({ on: true, secs: 1 });
    setProject(blank());
  };

  const openProject = useCallback(
    async (id: string) => {
      if (busy.current) return;
      await flush();
      const p = await getProject(id).catch(() => undefined);
      if (!p) return setProjects((list) => list.filter((x) => x.id !== id));
      busy.current = true;
      setOpening({ id, name: p.name });
      try {
        // Everything is read in first, so the stage goes from one whole project to the next.
        const loaded: Photo[] = [];
        for (let i = 0; i < p.photos.length; i += 6) {
          const batch = await Promise.all(
            p.photos.slice(i, i + 6).map(async (kept) => {
              const blob = await getFile(kept.key);
              if (!blob) return null;
              const file = blob instanceof File ? blob : new File([blob], kept.name, { type: blob.type });
              const photo = await loadPhoto(file).catch(() => null);
              return photo && { ...photo, saved: kept.key, film: kept.film ?? null, filmOn: kept.filmOn !== false };
            }),
          );
          loaded.push(...batch.filter((x): x is NonNullable<typeof x> => !!x));
        }
        let heard: Song | null = null;
        const blob = p.song && (await getFile(p.song.key));
        if (p.song && blob) {
          const buffer = await player.current.context().decodeAudioData(await blob.arrayBuffer());
          // The beat was found when the song was added, and kept.
          heard = { name: p.song.name, buffer, analysis: p.song.analysis, key: p.song.key };
        }
        const old = photosRef.current;
        player.current.pause();
        const set = p.settings;
        morph(() => {
          setPlaying(false);
          setSelected(null);
          setPace(set.pace);
          setFrame(set.frame);
          setFade(set.fade);
          setDesk(deskFrom({ desk: set.desk }));
          setOut(outFrom(set.out));
          setLength(set.length);
          setStart(set.start);
          setPhotos(loaded);
          setSong(heard);
          setProject({ id: p.id, name: p.name, named: p.named, created: p.created, opened: Date.now() });
          setShelf(false);
          setOpening(null);
          // The stage has the new photos from here on, so the old ones can go.
          queueMicrotask(() => old.forEach(releasePhoto));
        });
        rememberOpened(p.id);
      } catch {
        say(`${p.name} could not be opened.`);
        setOpening(null);
      }
      busy.current = false;
    },
    [flush, morph, say],
  );

  const newProject = useCallback(async () => {
    if (busy.current) return;
    await flush();
    const old = photosRef.current;
    player.current.pause();
    morph(() => {
      clearStage();
      setShelf(false);
      queueMicrotask(() => old.forEach(releasePhoto));
    });
    rememberOpened(null);
  }, [flush, morph]);

  const removeProject = useCallback(async (id: string) => {
    if (id === projectRef.current.id) {
      // The one on the stage: the stage empties first, so nothing writes it down again.
      const old = photosRef.current;
      player.current.pause();
      flushSync(clearStage);
      rememberOpened(null);
      old.forEach(releasePhoto);
    }
    await deleteProject(id).catch(() => {});
    setProjects((list) => list.filter((p) => p.id !== id));
  }, []);

  const renameProject = useCallback(async (id: string, name: string) => {
    // The one on the stage is written down with everything else.
    if (id === projectRef.current.id) return setProject((p) => ({ ...p, name, named: true }));
    const p = await getProject(id).catch(() => undefined);
    if (!p) return;
    const next = { ...p, name, named: true };
    await putProject(next).catch(() => {});
    setProjects((list) => list.map((x) => (x.id === id ? next : x)));
  }, []);

  const showShelf = async () => {
    await flush();
    morph(() => setShelf(true));
  };
  const hideShelf = useCallback(() => morph(() => setShelf(false)), [morph]);

  // On starting: the list of projects, and the last one back on the stage.
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    keepForGood();
    void listProjects()
      .then((list) => {
        setProjects(list);
        const last = lastOpened();
        if (last && list.some((p) => p.id === last)) void openProject(last);
      })
      .catch(() => {});
  }, [openProject]);

  // ----- The desk -----
  const tell = useCallback((text: string) => setSaid((s) => ({ text, n: (s?.n ?? 0) + 1 })), []);
  useEffect(() => {
    if (!said) return;
    const id = window.setTimeout(() => setSaid(null), 1500);
    return () => window.clearTimeout(id);
  }, [said]);

  /** While paused, plays the cut nearest the playhead once, so a change to how photos arrive shows. */
  const showCut = useCallback(() => {
    const L = live.current;
    if (!L.song || player.current.playing || L.again || L.plan.segs.length < 2) return;
    const on = segmentAt(L.plan, player.current.tick());
    L.again = { at: L.plan.segs[Math.max(1, on.n)].start, since: performance.now() };
  }, []);

  const moveFader = (key: ChannelKey, v: number) => {
    setDesk((d) => (d[key].on && d[key].v === v ? d : { ...d, [key]: { on: true, v } }));
    if (key === "slide") showCut();
  };
  const pressEye = (key: ChannelKey) => {
    const name = CHANNELS.find((c) => c.key === key)!.name;
    // Sliding only shows on a cut, so its cut is played; every other edit sweeps across the picture.
    if (key === "slide") {
      live.current.again = null;
      window.setTimeout(showCut, 0);
    } else live.current.wipe = { from: live.current.scene, since: performance.now() };
    tell(`${name} ${desk[key].on ? "off" : "on"}`);
    setDesk((d) => ({ ...d, [key]: { ...d[key], on: !d[key].on } }));
  };

  // ----- Films: one photo at a time, or all of them -----
  /** The change about to be made sweeps across the stage, from the video as it is now. */
  const sweep = () => void (live.current.wipe = { from: live.current.scene, since: performance.now() });
  const setFilm = (i: number, film: string | null) => {
    if ((photos[i]?.film ?? null) === film && photos[i]?.filmOn !== false) return;
    sweep();
    setPhotos((prev) => prev.map((p, k) => (k === i ? { ...p, film, filmOn: true } : p)));
  };
  const filmEye = (i: number) => {
    const p = photos[i];
    const film = filmOf(p?.film);
    if (!film) return;
    sweep();
    tell(`${film.name} ${p.filmOn === false ? "on" : "off"}`);
    setPhotos((prev) => prev.map((q, k) => (k === i ? { ...q, filmOn: q.filmOn === false } : q)));
  };
  const filmAll = (film: string | null) => {
    sweep();
    tell(film ? `${filmOf(film)?.name} on every photo` : "Every photo as shot");
    setPhotos((prev) => prev.map((p) => ({ ...p, film, filmOn: true })));
  };
  // The stage's eye. Held, it shows the video before any edit for as long as it is held; a short press keeps it there.
  const bareAt = useRef(0);
  const bareDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    sweep();
    bareAt.current = bare ? 0 : performance.now();
    setBare(!bare);
  };
  const bareUp = () => {
    if (bareAt.current && performance.now() - bareAt.current > 300) {
      sweep();
      setBare(false);
    }
    bareAt.current = 0;
  };

  /** A photo is picked to be worked on, so the video stops on it. */
  const pick = (i: number | null) => {
    if (i !== null && player.current.playing) {
      player.current.pause();
      setPlaying(false);
    }
    setSelected(i);
  };
  /** The picked photo's neighbour, with the playhead brought to it. */
  const step = (by: number) => {
    if (selected === null || !photos.length) return;
    const to = (selected + by + photos.length) % photos.length;
    const seg = plan.segs.find((s) => s.photo === to);
    if (seg) player.current.seek(seg.start);
    pick(to);
  };

  // The window was dragged: sliding it keeps the length rule, pulling an end makes the length yours.
  const moveRange = (a: number, b: number, how: "move" | "a" | "b") => {
    setStart(a);
    if (how !== "move" || length.kind === "custom" || length.kind === "all") setLength({ kind: "custom", end: b });
  };

  // Photos are being left out. Give them room by running longer; a song can only hold so many.
  const fitAll = () => {
    if (!song) return;
    const n = photos.length;
    const an = song.analysis;
    if (buildPlan(an, t0, an.duration, pace, n).segs.length >= n) {
      setLength({ kind: "fit" });
    } else if (roomFor(an, pace) >= n) {
      setStart(0);
      setLength({ kind: "fit" });
    } else {
      setStart(0);
      setLength({ kind: "all" });
      say(`This song has room for ${roomFor(an, pace)} photos ${pace === "beat" ? "on the beat" : "at this pace"}. The rest are left out.`);
    }
  };

  const render = useCallback(async () => {
    if (!song || !photos.length) return null;
    const { w, h } = frameSize(frame, out.size);
    player.current.pause();
    setPlaying(false);
    const abort = new AbortController();
    abortRef.current = abort;
    setRendering(0);
    try {
      return await exportMontage({
        plan,
        look,
        grade,
        photos,
        audio: song.buffer,
        width: w,
        height: h,
        fps: out.fps,
        signal: abort.signal,
        onProgress: (done, t) => {
          live.current.renderT = t;
          setRendering(done);
        },
      });
    } finally {
      live.current.renderT = null;
      abortRef.current = null;
      setRendering(null);
    }
  }, [song, photos, frame, out, plan, look, grade]);

  const exportVideo = async () => {
    if (rendering !== null) {
      abortRef.current?.abort();
      return;
    }
    if (!song) return;
    try {
      const blob = await render();
      if (!blob) return;
      const name = `${song.name} montage.mp4`;
      const size = `${(blob.size / 1048576).toFixed(1)} MB`;
      if ("__TAURI_INTERNALS__" in window) {
        // The desktop app: the shell writes the file into Downloads and opens the folder on it.
        const { invoke } = await import("@tauri-apps/api/core");
        const path = await invoke<string>("save_video", new Uint8Array(await blob.arrayBuffer()), {
          headers: { "x-name": encodeURIComponent(name) },
        });
        say(`Saved to Downloads: ${path.split(/[\\/]/).pop()} (${size})`);
        void invoke("reveal", { path }).catch(() => {});
        return;
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = name;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 120_000);
      say(`Saved ${name} (${size})`);
    } catch (err) {
      const why = err instanceof Error ? err.message : String(err);
      say(err instanceof Error && err.name === "AbortError" ? "Export cancelled" : `Export failed: ${why}`);
    }
  };

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (shelf || e.target instanceof HTMLInputElement || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.code === "Space") {
        if (e.target instanceof HTMLButtonElement) return;
        e.preventDefault();
        void toggle();
      } else if (e.key === "s" || e.key === "S") {
        if (photos.length > 1) shuffle();
      } else if ((e.key === "x" || e.key === "X" || e.key === "Delete" || e.key === "Backspace") && selected !== null) {
        remove(selected);
      } else if ((e.key === "ArrowLeft" || e.key === "ArrowRight") && selected !== null && !(e.target instanceof HTMLElement && e.target.closest('[role="slider"], [role="switch"]'))) {
        e.preventDefault();
        step(e.key === "ArrowLeft" ? -1 : 1);
      } else if (e.key === "Escape") setSelected(null);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });

  // A door for tests: load files and render without the file picker or a download, and hold the
  // screen at a chosen moment of the song (`at`) so pictures of it can be taken frame by frame.
  useEffect(() => {
    if (import.meta.env.DEV) {
      const at = (t: number | null) => void (live.current.renderT = t);
      (window as unknown as Record<string, unknown>).__downbeat = { ingest, render, song, plan, look, photos, player: player.current, at, desk, setDesk };
    }
  }, [ingest, render, song, plan, look, photos, desk]);

  // ----- What the stage says while something is still missing -----
  const named = record?.name ?? "New project";
  let title = "";
  let line = "";
  if (opening) {
    title = `Opening ${opening.name}`;
    line = "Bringing back its photos and its song.";
  } else if (listening) {
    title = "Finding the beat";
    line = "Listening through the whole song. This takes a few seconds.";
  } else if (!song && !photos.length) {
    title = "Drop photos and a song";
    line = "Or add each one below. DownBeat finds the beat and cuts your photos to it. Nothing leaves this computer.";
  } else if (!song) {
    title = "Now add a song";
    line = `${plural(photos.length, "photo")} in. They cut to the beat as soon as there is music.`;
  } else if (!photos.length) {
    title = "Now add your photos";
    line = `Found the beat at ${Math.round(song.analysis.bpm)} BPM. Add the photos to cut to it.`;
  }

  // The photo being worked on: its films lie along the bottom of the stage while the video is still.
  const picked = selected !== null && !playing && rendering === null ? (photos[selected] ?? null) : null;
  live.current.picked = picked ? selected : null;

  const hints = (
    <span className="keys">
      {photos.length > 0 && selected === null && <span className="keys-long">Click a photo for films, drag it to swap, drag it up to remove</span>}
      {song && (
        <span>
          <kbd>Space</kbd> {playing ? "Pause" : "Play"}
        </span>
      )}
      {photos.length > 1 && (
        <span>
          <kbd>S</kbd> Shuffle
        </span>
      )}
      {selected !== null && (
        <>
          <span>
            <kbd>←</kbd>
            <kbd>→</kbd> Next photo
          </span>
          <span>
            <kbd>X</kbd> Remove photo
          </span>
        </>
      )}
    </span>
  );

  // The picture's bits and the sound's, over the length of the video.
  const outSize = frameSize(frame, out.size);
  const megabytes = Math.max(1, Math.round(((videoBitrate(outSize.w, outSize.h, out.fps) + 192_000) * (t1 - t0)) / 8 / 1048576));
  const exportNote =
    rendering !== null
      ? "Click to cancel"
      : ready
        ? `${sizeName(out.size)}, ${out.fps} frames a second\n${clock(t1 - t0)}, about ${megabytes} MB`
        : !song && !photos.length
          ? "Needs photos and a song"
          : !song
            ? "Needs a song"
            : "Needs photos";

  return (
    <div className="app" ref={appRef} data-shelf={shelf || undefined} data-shape={frame} data-over={over || undefined} data-empty={(!song && !photos.length) || undefined}>
      <canvas className="ambient" ref={ambientRef} width={40} height={24} aria-hidden="true" />

      <div className="brand">
        <svg className="mark" viewBox="0 0 100 180" aria-hidden="true">
          <defs>
            <linearGradient id="mark-stem" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#b4a5ff" />
              <stop offset="1" stopColor="#ff4f7b" />
            </linearGradient>
            <linearGradient id="mark-hit" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#ff4f7b" />
              <stop offset="1" stopColor="#ffa24a" />
            </linearGradient>
          </defs>
          <rect x="78" y="4" width="22" height="134" rx="11" fill="url(#mark-stem)" />
          <circle className="mark-hit" cx="50" cy="126" r="50" fill="url(#mark-hit)" />
        </svg>
        DownBeat
        {/* The way to every project. It is there once there is more than this stage to go to. */}
        {projects.length > 0 && (
          <Deck projects={projects} current={project.id} name={named} shape={frame} onOpen={() => void showShelf()} />
        )}
      </div>

      <main className="stage-wrap" ref={wrapRef}>
        <div className="stage" style={{ width: box.w, height: box.h }}>
          <div className="glow" />
          <canvas ref={canvasRef} width={Math.max(1, Math.round(box.w * scale))} height={Math.max(1, Math.round(box.h * scale))} />
          {edited && rendering === null && (
            <button
              className="bare press"
              aria-pressed={bare}
              aria-label={bare ? "Showing the video before any edit. Press to bring the edits back." : "Hold to see the video before any edit"}
              title={bare ? "Bring the edits back" : "Hold to see the video before any edit. A short press keeps it."}
              onPointerDown={bareDown}
              onPointerUp={bareUp}
              onPointerCancel={bareUp}
              onClick={(e) => {
                // Keyboard only: a pointer is handled on press and release.
                if (e.detail === 0) {
                  sweep();
                  setBare(!bare);
                }
              }}
            >
              <Eye open={!bare} />
              {bare ? "Before" : "After"}
            </button>
          )}
          {said && (
            <div className="said" key={said.n} role="status">
              {said.text}
            </div>
          )}
          {title && (
            <div className="card" data-busy={listening || undefined}>
              <h1>{title}</h1>
              <p>{line}</p>
            </div>
          )}
        </div>
      </main>

      <section className="tile now" data-off={!song || undefined}>
        <div className="ring">
          <svg viewBox="0 0 64 64" aria-hidden="true">
            <circle className="ring-track" cx="32" cy="32" r="30" />
            <circle className="ring-fill" ref={ringRef} cx="32" cy="32" r="30" pathLength={1} />
          </svg>
          <button className="play press" onClick={toggle} aria-label={playing ? "Pause" : "Play"} disabled={!song}>
            <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
              {playing ? <path d="M7 5h3.6v14H7zM13.4 5H17v14h-3.6z" /> : <path d="M8 4.6v14.8a.6.6 0 0 0 .92.5l11.3-7.4a.6.6 0 0 0 0-1L8.92 4.1A.6.6 0 0 0 8 4.6z" />}
            </svg>
          </button>
        </div>
        <div className="time">
          <span ref={timeRef}>0:00</span>
          <em>{song ? `of ${clock(t1 - t0)}` : "No song yet"}</em>
        </div>
        {song && (
          <div className="bpm">
            <b>{Math.round(song.analysis.bpm)}</b>
            <i>BPM</i>
          </div>
        )}
      </section>

      <section className="tile pace-tile">
        <div className="pace" role="radiogroup" aria-label="When the photo changes">
          {PACES.map((o) => (
            <button key={o.key} role="radio" aria-checked={pace === o.key} title={paceLabel(o.key)} className="pace-opt press" onClick={() => setPace(o.key)}>
              <PaceGlyph pace={o.key} />
              {o.name}
            </button>
          ))}
        </div>
        <span className="pace-label tile-note">{paceLabel(pace)}</span>
      </section>

      <Desk desk={desk} onMove={moveFader} onEye={pressEye} />

      <Output shape={frame} onShape={pickFrame} out={out} onOut={setOut} ready={ready} rendering={rendering} onExport={exportVideo} note={exportNote} />

      <Timeline
        ref={timelineRef}
        analysis={analysis}
        plan={plan}
        photos={shots}
        photoCount={photos.length}
        song={song ? { name: song.name, bpm: song.analysis.bpm } : null}
        listening={listening}
        selected={selected}
        fade={fade}
        length={length}
        onSeek={(t) => player.current.seek(t)}
        onRange={moveRange}
        onLength={(l) => {
          if (l.kind === "all") setStart(0);
          setLength(l);
        }}
        onFitAll={fitAll}
        onFade={setFade}
        onSwap={swap}
        onRemove={remove}
        onSelect={pick}
        films={
          picked && (
            <FilmShelf
              photo={picked}
              index={selected!}
              count={photos.length}
              others={photos.some((p, k) => k !== selected && !!filmOf(p.film))}
              onPick={(film) => setFilm(selected!, film)}
              onEye={() => filmEye(selected!)}
              onAll={filmAll}
            />
          )
        }
        onAddPhotos={() => photoPick.current?.click()}
        onAddSong={() => songPick.current?.click()}
        hints={hints}
      />

      <input
        ref={photoPick}
        type="file"
        multiple
        hidden
        accept="image/*"
        onChange={(e) => {
          void ingest(Array.from(e.target.files ?? []));
          e.target.value = "";
        }}
      />
      <input
        ref={songPick}
        type="file"
        hidden
        accept="audio/*,.mp3,.wav,.m4a,.flac,.ogg"
        onChange={(e) => {
          void ingest(Array.from(e.target.files ?? []));
          e.target.value = "";
        }}
      />

      {over && (
        <div className="dropveil">
          <div className="dropveil-ring" />
          <span>Let go</span>
        </div>
      )}
      {shelf && (
        <Shelf
          projects={projects}
          current={record ? project.id : null}
          opening={opening?.id ?? null}
          shape={frame}
          onOpen={(id) => void openProject(id)}
          onNew={() => void newProject()}
          onDelete={(id) => void removeProject(id)}
          onRename={(id, name) => void renameProject(id, name)}
          onClose={hideShelf}
        />
      )}
      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
    </div>
  );
}
