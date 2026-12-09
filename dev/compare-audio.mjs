// A second opinion on a real recording, which has no answer key: finds the plainly audible
// hits a different way (loudness jumping within a few hundredths of a second, so the slow swell
// of a pumping mix does not count) and compares them with where the cuts fall.
//   node --experimental-strip-types --no-warnings dev/compare-audio.mjs song.mp3 [...]
import { execFileSync } from "node:child_process";
const { analyzeMono } = await import("../src/audio/analyze.ts");
const { buildPlan } = await import("../src/montage/plan.ts");
const sr = 44100;

for (const file of process.argv.slice(2)) {
  const raw = execFileSync("ffmpeg", ["-v", "error", "-i", file, "-ac", "1", "-ar", String(sr), "-f", "f32le", "-"], { maxBuffer: 1 << 30 });
  const x = new Float32Array(new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength / 4));
  const an = analyzeMono(new Float32Array(x), sr);
  const plan = buildPlan(an, 0, an.duration, "beat", 9999);
  const cuts = plan.segs.filter((s) => s.n > 0 && !s.soft).map((s) => s.start);

  // Loudness every 10 ms, over 30 ms, so a low bass note does not flicker.
  const hop = Math.round(sr * 0.01);
  const n = Math.floor(x.length / hop) - 3;
  const lv = new Float32Array(n);
  let peak = 0;
  for (let f = 0; f < n; f++) {
    let s = 0;
    for (let i = 0; i < hop * 3; i++) s += x[f * hop + i] ** 2;
    lv[f] = Math.sqrt(s / (hop * 3));
    peak = Math.max(peak, lv[f]);
  }
  const jumps = [];
  for (let f = 6; f < n - 4; f++) {
    const before = Math.max(1e-4, lv[f - 2], lv[f - 3], lv[f - 4]);
    const after = Math.max(lv[f + 1], lv[f + 2]);
    const ratio = after / before;
    if (ratio >= 1.5 && after >= 0.1 * peak) jumps.push({ t: (f + 1) * 0.01, ratio, level: after / peak });
  }
  // One per 90 ms: the sharpest.
  const hits = [];
  for (const j of jumps) {
    const last = hits[hits.length - 1];
    if (last && j.t - last.t < 0.09) {
      if (j.ratio > last.ratio) hits[hits.length - 1] = j;
    } else hits.push(j);
  }
  const plain = hits.filter((h) => h.ratio >= 3 && h.level >= 0.25);
  const near = (list, t, tol = 0.07) => list.some((v) => Math.abs(v - t) <= tol);
  const caught = plain.filter((h) => near(cuts, h.t));
  const unexplained = cuts.filter((t) => !near(hits.map((h) => h.t), t));
  console.log(`\n${file.split(/[\/]/).pop()}: ${an.duration.toFixed(0)} s, ${an.bpm.toFixed(0)} BPM, ${cuts.length} cuts on hits, ${plan.segs.filter((s) => s.soft).length} gentle fades`);
  console.log(`  plainly audible hits (loudness triples in an instant): ${plain.length}, of which a cut lands on ${caught.length} (${((caught.length / Math.max(1, plain.length)) * 100).toFixed(0)}%)`);
  const missed = plain.filter((h) => !near(cuts, h.t));
  if (missed.length) console.log("    no cut at: " + missed.slice(0, 20).map((h) => `${h.t.toFixed(2)}(x${h.ratio.toFixed(1)})`).join(" "));
  console.log(`  cuts where loudness does not jump at all: ${unexplained.length} of ${cuts.length}`);
  if (unexplained.length) console.log("    at: " + unexplained.slice(0, 24).map((t) => t.toFixed(2)).join(" "));
  const gaps = cuts.slice(1).map((t, i) => t - cuts[i]).sort((a, b) => a - b);
  console.log(`  time between cuts: shortest ${gaps[0]?.toFixed(2)} s, typical ${gaps[gaps.length >> 1]?.toFixed(2)} s, longest ${gaps[gaps.length - 1]?.toFixed(2)} s`);
}
