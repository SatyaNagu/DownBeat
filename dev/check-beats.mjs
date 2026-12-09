// Runs the beat analysis on the test music and says how well the cuts match the beat.
//   node --experimental-strip-types --no-warnings dev/check-beats.mjs [audio files...]
import { execFileSync } from "node:child_process";
import { ALL, SR } from "./songs.mjs";
const { analyzeMono } = await import("../src/audio/analyze.ts");
const { buildPlan } = await import("../src/montage/plan.ts");

const near = (list, t, tol) => list.some((x) => Math.abs(x - t) <= tol);
const TOL = 0.05;
let worst = 1;

for (const make of ALL) {
  const song = make();
  const an = analyzeMono(song.samples, SR);
  const plan = buildPlan(an, 0, an.duration, "beat", 9999);
  const hard = plan.segs.filter((s) => s.n > 0 && !s.soft).map((s) => s.start);
  const soft = plan.segs.filter((s) => s.soft).map((s) => s.start);
  const must = song.main ?? song.beat;
  const caught = must.filter((t) => near(hard, t, TOL)).length;
  const wrong = hard.filter((t) => !near(song.beat, t, TOL));
  const onIgnored = wrong.filter((t) => near(song.ignore, t, TOL)).length;
  const inQuiet = song.quiet ? hard.filter((t) => t > song.quiet[0] && t < song.quiet[1]).length : 0;
  const recall = caught / must.length;
  worst = Math.min(worst, recall);
  console.log(
    `${song.name.padEnd(36)} ${an.bpm.toFixed(0).padStart(3)} BPM  ${song.main ? "heavy beats" : "beats caught"} ${String(caught).padStart(3)}/${String(must.length).padEnd(3)} (${(recall * 100).toFixed(0).padStart(3)}%)  ` +
      `cuts off the beat ${String(wrong.length).padStart(2)} (${onIgnored} on a voice or hat)  gentle fades ${soft.length}` +
      (song.quiet ? `  cuts in the held chord ${inQuiet}` : ""),
  );
  if (wrong.length) console.log("    off the beat at: " + wrong.slice(0, 14).map((t) => t.toFixed(2)).join(" ") + (wrong.length > 14 ? " ..." : ""));
  const missed = must.filter((t) => !near(hard, t, TOL));
  if (missed.length) console.log("    missed: " + missed.slice(0, 14).map((t) => t.toFixed(2)).join(" ") + (missed.length > 14 ? " ..." : ""));
}

// Real recordings have no answer key. Report how regular the cuts are against the song's own pulse.
for (const file of process.argv.slice(2)) {
  const raw = execFileSync("ffmpeg", ["-v", "error", "-i", file, "-ac", "1", "-ar", String(SR), "-f", "f32le", "-"], { maxBuffer: 1 << 30 });
  const an = analyzeMono(new Float32Array(new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength / 4)), SR);
  const plan = buildPlan(an, 0, an.duration, "beat", 9999);
  const hard = plan.segs.filter((s) => s.n > 0 && !s.soft).map((s) => s.start);
  const soft = plan.segs.filter((s) => s.soft).length;
  const onBeat = hard.filter((t) => near(an.beats, t, TOL)).length;
  const half = an.beats.map((b, i) => (b + (an.beats[i + 1] ?? b + an.period)) / 2);
  const onHalf = hard.filter((t) => !near(an.beats, t, TOL) && near(half, t, TOL)).length;
  console.log(`\n${file.split(/[\\/]/).pop()}: ${an.duration.toFixed(0)} s, ${an.bpm.toFixed(0)} BPM, ${an.beats.length} beats`);
  console.log(`  ${hard.length} cuts on hits (${onBeat} on the beat, ${onHalf} on the half beat, ${hard.length - onBeat - onHalf} elsewhere), ${soft} gentle fades`);
  const rows = [];
  for (let a = 0; a < an.duration; a += 8) {
    const inside = plan.segs.filter((s) => s.start >= a && s.start < a + 8);
    const marks = inside.map((s) => {
      const t = s.start;
      return s.soft ? "~" : near(an.beats, t, TOL) ? "B" : near(half, t, TOL) ? "h" : "x";
    });
    rows.push(`  ${String(a).padStart(3)}s  ${marks.join("")}`);
  }
  console.log(rows.join("\n"));
  console.log("  B on the beat, h half beat, x elsewhere, ~ gentle fade");
}
