import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { demoAnalysis, type Analysis } from "./audio/analyze";
import { Player } from "./audio/player";
import { CHANNELS, DESK_AT_FIRST, Desk, heard, type ChannelKey, type DeskState } from "./components/Desk";
import { FilmShelf } from "./components/FilmShelf";
import { Timeline, type Fade, type TimelineHandle } from "./components/Timeline";
import { byName, demoPhotos, loadPhoto, releasePhoto, type Photo } from "./media/photos";
import { exportMontage } from "./montage/export";
import { buildPlan, paceLabel, resolveRange, roomFor, type Length, type Pace } from "./montage/plan";
import { filmOf, type Grade } from "./montage/films";
import { segmentAt } from "./montage/plan";
import { drawFrame, type Look } from "./montage/render";
import { needsBaking, shotOf } from "./montage/shots";

/** Everything the stage needs to draw the video one way: with an edit, or without it. */
type Scene = { look: Look; grade: Grade; shots: Photo[]; plain: boolean };
/** How long an edit takes to sweep across the stage when its eye is pressed. */
const WIPE_MS = 620;

type Song = { name: string; buffer: AudioBuffer; analysis: Analysis };
type FrameKey = "wide" | "square" | "tall";

const FRAMES: Record<FrameKey, { w: number; h: number; name: string; size: string; gw: number; gh: number }> = {
  wide: { w: 1920, h: 1080, name: "Wide, 16:9", size: "1080p", gw: 24, gh: 13.5 },
  square: { w: 1080, h: 1080, name: "Square, 1:1", size: "1080 square", gw: 17, gh: 17 },
  tall: { w: 1080, h: 1920, name: "Tall, 9:16", size: "1080 by 1920", gw: 12, gh: 21 },
};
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
type Saved = { pace: Pace; frame: FrameKey; fade: Fade; desk: DeskState; length: Length };
const KEY = "downbeat:v1";
function saved(): Partial<Saved> & { bloom?: boolean } {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<Saved> & { bloom?: boolean };
  } catch {
    return {};
  }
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
  const scene: Scene = useMemo(() => ({ look, grade, shots, plain: false }), [look, grade, shots]);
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
    localStorage.setItem(KEY, JSON.stringify({ pace, frame, fade, desk, length } satisfies Saved));
  }, [pace, frame, fade, desk, length]);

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
    const tick = () => {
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
      const fa = FRAMES[frame].w / FRAMES[frame].h;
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
  const pickFrame = (k: FrameKey) => {
    if (k === frame) return;
    type Moving = { ready?: Promise<unknown>; finished?: Promise<unknown> };
    const doc = document as Document & { startViewTransition?: (change: () => void) => Moving };
    if (!doc.startViewTransition || matchMedia("(prefers-reduced-motion: reduce)").matches) return setFrame(k);
    const moving = doc.startViewTransition(() => flushSync(() => setFrame(k)));
    // Picking another shape mid-move cuts this one short, which is fine.
    moving.ready?.catch(() => {});
    moving.finished?.catch(() => {});
  };

  // ----- Files in -----
  const say = useCallback((text: string) => {
    setToast(text);
    window.clearTimeout((say as { timer?: number }).timer);
    (say as { timer?: number }).timer = window.setTimeout(() => setToast(null), 5200);
  }, []);

  const ingest = useCallback(
    async (files: File[]) => {
      const images = files.filter(isImage).sort(byName);
      const songs = files.filter((f) => !isImage(f) && isAudio(f));
      let unread = files.length - images.length - songs.length;

      for (let i = 0; i < images.length; i += 6) {
        const batch = await Promise.all(images.slice(i, i + 6).map((f) => loadPhoto(f).catch(() => null)));
        const good = batch.filter((p): p is Photo => !!p);
        unread += batch.length - good.length;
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
          setSong({ name: file.name.replace(/\.[^.]+$/, ""), buffer, analysis: found });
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
    const { w, h } = FRAMES[frame];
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
  }, [song, photos, frame, plan, look, grade]);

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
      if (e.target instanceof HTMLInputElement || e.ctrlKey || e.metaKey || e.altKey) return;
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
  let title = "";
  let line = "";
  if (listening) {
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
      {photos.length > 0 && selected === null && <span className="keys-long">Click a photo for its films. Drag it onto another to swap, or up and out to remove</span>}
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

  const exportNote =
    rendering !== null
      ? "Click to cancel"
      : ready
        ? `${FRAMES[frame].size}, ${clock(t1 - t0)}, MP4`
        : !song && !photos.length
          ? "Needs photos and a song"
          : !song
            ? "Needs a song"
            : "Needs photos";

  return (
    <div className="app" ref={appRef} data-shape={frame} data-over={over || undefined} data-empty={(!song && !photos.length) || undefined}>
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
      </div>

      <main className="stage-wrap" ref={wrapRef}>
        <div className="stage" style={{ width: box.w, height: box.h }}>
          <div className="glow" />
          <canvas ref={canvasRef} width={Math.max(1, Math.round(box.w * scale))} height={Math.max(1, Math.round(box.h * scale))} />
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

      <section className="tile output">
        <div className="out-in">
          <div className="frames" role="radiogroup" aria-label="Video shape">
            {(Object.keys(FRAMES) as FrameKey[]).map((k) => (
              <button key={k} role="radio" aria-checked={frame === k} aria-label={FRAMES[k].name} title={FRAMES[k].name} className="frame-opt press" onClick={() => pickFrame(k)}>
                <i style={{ width: FRAMES[k].gw, height: FRAMES[k].gh }} />
              </button>
            ))}
          </div>
          <button
            className="export press"
            data-busy={rendering !== null || undefined}
            disabled={!ready}
            onClick={exportVideo}
            style={{ "--done": rendering ?? 0 } as React.CSSProperties}
          >
            <span className="export-fill" />
            <span className="export-text">{rendering !== null ? `Rendering ${Math.round(rendering * 100)}%` : "Export video"}</span>
            <small>{exportNote}</small>
          </button>
        </div>
      </section>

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
      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
    </div>
  );
}
