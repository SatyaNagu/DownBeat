// Test material with known answers: a synthesized song at an exact tempo and numbered
// photos in mixed shapes. Only loaded by hand from the dev server; never part of the app.

export function makeSong({ bpm = 128, offset = 0.5, dur = 42, name = "Test Track" } = {}) {
  const sr = 44100;
  const period = 60 / bpm;
  const n = Math.floor(sr * dur);
  const L = new Float32Array(n);
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
  const beats = Math.floor((dur - offset) / period);
  for (let b = 0; b < beats; b++) {
    const t0 = offset + b * period;
    const s0 = Math.floor(t0 * sr);
    const loud = b >= 16 && b < 64 ? 1 : b >= 64 ? 0.55 : 0.18;
    const pos = b % 4;
    if (loud > 0.5 || pos === 0) {
      const amp = (pos === 0 ? 0.95 : 0.7) * (loud > 0.5 ? 1 : 0.5);
      for (let i = 0; i < sr * 0.22 && s0 + i < n; i++) {
        const t = i / sr;
        const f = 50 + 90 * Math.exp(-t / 0.03);
        L[s0 + i] += amp * Math.sin(2 * Math.PI * f * t) * Math.exp(-t / 0.07);
      }
    }
    if (loud > 0.5 && (pos === 1 || pos === 3)) {
      for (let i = 0; i < sr * 0.14 && s0 + i < n; i++) L[s0 + i] += 0.4 * rnd() * Math.exp(-(i / sr) / 0.04);
    }
    const h0 = Math.floor((t0 + period / 2) * sr);
    for (let i = 0; i < sr * 0.04 && h0 + i < n; i++) L[h0 + i] += 0.16 * loud * rnd() * Math.exp(-(i / sr) / 0.012);
    const root = [110, 98, 130.8, 87.3][Math.floor(b / 4) % 4];
    for (let i = 0; i < sr * period && s0 + i < n; i++) {
      const t = i / sr;
      L[s0 + i] += 0.07 * (0.4 + loud) * (Math.sin(2 * Math.PI * root * 2 * t) + Math.sin(2 * Math.PI * root * 3 * t) * 0.6);
    }
  }
  const wav = new DataView(new ArrayBuffer(44 + n * 2));
  const w = (o, s) => [...s].forEach((c, i) => wav.setUint8(o + i, c.charCodeAt(0)));
  w(0, "RIFF");
  wav.setUint32(4, 36 + n * 2, true);
  w(8, "WAVEfmt ");
  wav.setUint32(16, 16, true);
  wav.setUint16(20, 1, true);
  wav.setUint16(22, 1, true);
  wav.setUint32(24, sr, true);
  wav.setUint32(28, sr * 2, true);
  wav.setUint16(32, 2, true);
  wav.setUint16(34, 16, true);
  w(36, "data");
  wav.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) wav.setInt16(44 + i * 2, Math.max(-1, Math.min(1, L[i])) * 32767, true);
  return new File([wav.buffer], `${name} ${bpm}.wav`, { type: "audio/wav" });
}

export async function makePhotos(count = 14) {
  const shapes = [[1600, 1067], [1067, 1600], [1600, 900], [1200, 1200], [1600, 1067], [900, 1600], [1600, 1200]];
  const photos = [];
  for (let i = 0; i < count; i++) {
    const [W, H] = shapes[i % shapes.length];
    const c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    const g = c.getContext("2d");
    const hue = (i * 47) % 360;
    const gr = g.createLinearGradient(0, 0, W, H);
    gr.addColorStop(0, `hsl(${hue} 70% 55%)`);
    gr.addColorStop(1, `hsl(${(hue + 60) % 360} 70% 22%)`);
    g.fillStyle = gr;
    g.fillRect(0, 0, W, H);
    for (let k = 0; k < 14; k++) {
      g.fillStyle = `hsl(${(hue + k * 25) % 360} 80% ${40 + ((k * 7) % 40)}% / .5)`;
      g.beginPath();
      g.arc((k * 331 + i * 97) % W, (k * 173 + i * 59) % H, 60 + ((k * 37) % 200), 0, 7);
      g.fill();
    }
    g.fillStyle = "#fff";
    g.font = `bold ${Math.min(W, H) * 0.4}px sans-serif`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(String(i + 1), W / 2, H / 2);
    const blob = await new Promise((r) => c.toBlob(r, "image/jpeg", 0.85));
    photos.push(new File([blob], `IMG_${String(i + 1).padStart(4, "0")}.jpg`, { type: "image/jpeg" }));
  }
  return photos;
}
