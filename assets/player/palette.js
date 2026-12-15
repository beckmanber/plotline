// Choose a stable color for each folder, including folders discovered through renames.
const palettes = [
  [172, 204, 234],
  [103, 164, 180],
  [216, 103, 64],
  [201, 167, 128],
  [231, 185, 119],
  [184, 181, 170],
  [163, 147, 200],
  [140, 177, 146],
];
const kinds = { docs: 0, src: 1, tests: 2, flask: 3, examples: 4, "": 5, scripts: 6, "*": 7 };
const used = new Set();
for (const g of [...groups].sort(
  (a, b) => Number(Object.hasOwn(kinds, b.path)) - Number(Object.hasOwn(kinds, a.path)),
)) {
  let tone = Object.hasOwn(kinds, g.path) ? kinds[g.path] : hash(g.path) % 8;
  while (used.has(tone)) tone = (tone + 1) % 8;
  used.add(tone);
  g.tone = tone;
}
