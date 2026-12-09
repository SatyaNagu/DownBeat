// Draws the repository banner on a canvas, with the app's own fonts and colours.
// Run from the dev server's page: (await import("/dev/banner.js")).drawBanner(2) gives a 2560 x 1280 canvas.

export async function drawBanner(scale = 1) {
  const W = 1280;
  const H = 640;
  await Promise.all([document.fonts.load('800 132px "Bricolage Grotesque Variable"'), document.fonts.load('500 32px "Figtree Variable"')]);
  const c = document.createElement("canvas");
  c.width = W * scale;
  c.height = H * scale;
  const g = c.getContext("2d");
  g.scale(scale, scale);

  // The room: a plum night lit from three sides.
  g.fillStyle = "#120f18";
  g.fillRect(0, 0, W, H);
  const light = (x, y, r, colour, alpha) => {
    const grad = g.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, colour);
    grad.addColorStop(1, "transparent");
    g.globalAlpha = alpha;
    g.fillStyle = grad;
    g.fillRect(0, 0, W, H);
    g.globalAlpha = 1;
  };
  light(230, 330, 460, "#ff4f7b", 0.3);
  light(1010, 60, 520, "#b4a5ff", 0.22);
  light(1240, 660, 420, "#ffa24a", 0.16);

  // The mark: a lowercase d that is also a note. 100 x 180 units, drawn 1.62 times larger.
  {
    const k = 1.62;
    const x0 = 132;
    const y0 = 168;
    g.save();
    g.translate(x0, y0);
    g.scale(k, k);
    g.save();
    g.filter = `blur(${22 * scale}px)`;
    g.globalAlpha = 0.6;
    g.fillStyle = "#ff4f7b";
    g.beginPath();
    g.arc(50, 126, 52, 0, Math.PI * 2);
    g.fill();
    g.restore();
    const stem = g.createLinearGradient(0, 4, 0, 138);
    stem.addColorStop(0, "#b4a5ff");
    stem.addColorStop(1, "#ff4f7b");
    g.fillStyle = stem;
    g.beginPath();
    g.roundRect(78, 4, 22, 134, 11);
    g.fill();
    const dot = g.createLinearGradient(0, 76, 100, 176);
    dot.addColorStop(0, "#ff4f7b");
    dot.addColorStop(1, "#ffa24a");
    g.fillStyle = dot;
    g.beginPath();
    g.arc(50, 126, 50, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = "rgb(255 255 255 / 0.2)";
    g.beginPath();
    g.arc(34, 109, 13, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }

  // The name and what it does.
  const X = 388;
  g.textBaseline = "alphabetic";
  g.fillStyle = "#f4f0fb";
  g.font = '800 132px "Bricolage Grotesque Variable", system-ui, sans-serif';
  g.letterSpacing = "-3px";
  g.fillText("DownBeat", X - 6, 292);
  g.letterSpacing = "0px";
  g.font = '500 32px "Figtree Variable", system-ui, sans-serif';
  g.fillStyle = "#d9d2ea";
  g.fillText("Drop photos and a song. Get a video cut to the beat.", X, 352);
  g.font = '500 22px "Figtree Variable", system-ui, sans-serif';
  g.fillStyle = "#a097b6";
  g.fillText("Finds the beat itself. Everything runs on your computer.", X, 392);

  // The timeline: photos in a row, the song under them, a dot under every hit, the playhead on one.
  const pitch = 32;
  const count = 26;
  const colours = ["#ff4f7b", "#b4a5ff", "#ffa24a", "#8c78f0", "#ff8fb0", "#6f8cff", "#ffbf80", "#c79bff"];
  for (let i = 0; i < count; i++) {
    const x = X + i * pitch;
    const grad = g.createLinearGradient(0, 456, 0, 524);
    grad.addColorStop(0, colours[(i * 3) % colours.length]);
    grad.addColorStop(1, colours[(i * 3 + 1) % colours.length]);
    g.globalAlpha = 0.92;
    g.fillStyle = grad;
    g.beginPath();
    g.roundRect(x, 456, pitch - 8, 68, 9);
    g.fill();
  }
  g.globalAlpha = 1;
  let seed = 11;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < count * 4; i++) {
    const x = X + i * 8;
    const into = i % 4;
    const strong = Math.floor(i / 4) % 4 === 0;
    const h = into === 0 ? (strong ? 40 : 28) : 6 + rnd() * (into === 1 ? 16 : 10);
    g.fillStyle = into === 0 ? "rgb(180 165 255 / 0.85)" : "rgb(180 165 255 / 0.4)";
    g.beginPath();
    g.roundRect(x, 584 - h, 4, h, 2);
    g.fill();
    if (into === 0) {
      g.fillStyle = "#ff4f7b";
      g.beginPath();
      g.arc(x + 2, 600, strong ? 4.5 : 3, 0, Math.PI * 2);
      g.fill();
    }
  }
  const px = X + 8 * pitch - 4;
  g.fillStyle = "#ffa24a";
  g.beginPath();
  g.roundRect(px - 2, 442, 4, 150, 2);
  g.fill();
  g.beginPath();
  g.arc(px, 442, 7, 0, Math.PI * 2);
  g.fill();
  return c;
}
