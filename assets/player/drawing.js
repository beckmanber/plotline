// Shared drawing primitives, typography, and the seeded star field.
const stellar = random(2048);
const stars = Array.from({ length: 1300 }, () => [stellar(), stellar(), stellar()]);
function dot(c, x, y, r, color) {
  c.beginPath();
  c.arc(x, y, r, 0, tau);
  c.fillStyle = color;
  c.fill();
}

function fit(c, s, width) {
  if (c.measureText(s).width <= width) return s;
  let a = 0,
    b = s.length;
  while (a + 1 < b) {
    const mid = (a + b) >>> 1;
    if (c.measureText(s.slice(0, mid) + "…").width <= width) a = mid;
    else b = mid;
  }
  return s.slice(0, a) + "…";
}

function wrap(c, str, width) {
  const lines = [""];
  for (const word of str.split(" ")) {
    const next = (lines.at(-1) + " " + word).trim();
    if (c.measureText(next).width > width && lines.at(-1)) lines.push(word);
    else lines[lines.length - 1] = next;
  }
  return lines.map((line) => fit(c, line, width));
}

const folderName = (g) => (g.path === "" ? "root" : g.path === "*" ? "other" : g.name);
function folderSize(g, short) {
  if (!g.live.length) return "0 files";
  const size = count(g.live.length, "file");
  return short ? size : size + "  ·  " + count(g.lines, "line");
}

const mono = "ui-monospace, Menlo, monospace";
const sans = "Plotline, sans-serif";
const serif = "Georgia, 'Times New Roman', serif";
function label(c, s, x, y, size, font = sans, ink = white, align = "left", width = Infinity) {
  c.font = size + "px " + font;
  c.textAlign = align;
  c.fillStyle = ink;
  c.fillText(fit(c, s, width), x, y);
}
