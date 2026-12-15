// Keep planet positions stable as folders appear and line counts change.
// Allocate once, in order of appearance. The first pair gets central slots.
// A folder never cedes its place while it is empty.
const birth = groups.map(() => Infinity);
for (const f of files) {
  const first = f.moves[0]?.source ?? f.group;
  birth[first] = Math.min(birth[first], f.sizes[0][0]);
  for (const m of f.moves) birth[m.target] = Math.min(birth[m.target], m.commit);
}
const worldOrder = groups
  .map((g) => g.id)
  .filter((id) => isFinite(birth[id]))
  .sort((a, b) => birth[a] - birth[b]);
const smooth = (t) => {
  t = clamp(t);
  return t * t * (3 - 2 * t);
};
// Integrate each line-count change over a short interval. Labels use exact
// commit values. Animation does not depend on how many frames were rendered.
const deltas = groups.map(() => new Map());
function addLines(id, index, value) {
  const totals = deltas[id];
  totals.set(index, (totals.get(index) ?? 0) + value);
}
for (const f of files) {
  let prior = 0,
    folder = f.moves[0]?.source ?? f.group,
    j = 0;
  for (const [index, value] of f.sizes) {
    const lines = Math.max(0, value);
    if (f.moves[j]?.commit === index) {
      addLines(folder, index, -prior);
      prior = 0;
      folder = f.moves[j++].target;
    }
    addLines(folder, index, lines - prior);
    prior = lines;
  }
}
const curves = deltas.map((totals) => [...totals].filter(([i]) => i > 0).sort((a, b) => a[0] - b[0]));
function animatedLines(g, index, clock) {
  const curve = curves[g.id];
  let value = g.lines;
  for (let i = upper(curve, index, (e) => e[0]) - 1; i >= 0; i--) {
    const [commit, delta] = curve[i],
      age = clock - eventTimes[commit];
    if (age >= 0.65) break;
    value -= delta * (1 - smooth(age / 0.65));
  }
  return Math.max(0, value);
}
function layout(state, box, mobile, unit, focus, index, clock, still) {
  const { x, y, w, h } = box,
    n = worldOrder.length;
  const cols = mobile ? (n <= 2 ? 1 : n <= 6 ? 2 : 3) : n <= 3 ? n : n === 4 ? 2 : n <= 6 ? 3 : 4;
  const rows = Math.ceil(n / cols),
    cell = w / cols,
    row = h / rows;
  const slots = Array.from({ length: n }, (_, i) => {
    const line = Math.floor(i / cols),
      across = Math.min(cols, n - line * cols);
    const dx = (i % cols) - (across - 1) / 2;
    const stagger = mobile || n === 1 ? 0 : Math.sin(i * 3.7 + 2) * row * (rows === 1 ? 0.115 : 0.043);
    return {
      x: x + w / 2 + dx * cell,
      y: y + row * (line + 0.5) - unit * 1.25 + stagger,
      score: Math.abs(dx) + 0.4 * Math.abs(line - (rows - 1) / 2),
    };
  }).sort((a, b) => a.score - b.score);
  const room = Math.max(8, Math.min(cell * 0.465, (row - 40 * unit) * 0.47));
  const first = worldOrder.filter((id) => birth[id] === 0).length;
  const initial = slots.slice(0, first);
  const centerX = initial.reduce((sum, p) => sum + p.x, 0) / Math.max(1, first);
  const centerY = initial.reduce((sum, p) => sum + p.y, 0) / Math.max(1, first);
  const close = !still && first > 0 && first <= 2 && n > first ? 1 - smooth((clock - 0.15) / 2.75) : 0;
  const halfW = Math.max(...initial.map((p) => Math.abs(p.x - centerX)), 0) + room;
  const halfH = Math.max(...initial.map((p) => Math.abs(p.y - centerY)), 0) + room;
  const limit = Math.min(w / (2 * halfW), (h - 3.4 * unit) / (2 * halfH));
  const zoom = 1 + close * clamp(limit - 1, 0, first === 1 ? 0.95 : 0.63);
  const max = Math.max(1, peakLines * 0.28);
  return worldOrder.flatMap((id, i) => {
    if (index < birth[id]) return [];
    const g = state.worlds[id],
      slot = slots[i];
    const born = eventTimes[birth[id]];
    const intro = still || born === 0 ? 1 : 0.25 + 0.75 * smooth((clock - born) / 0.65);
    const lines = still ? g.lines : animatedLines(g, index, clock);
    const size = 0.25 + 0.47 * Math.cbrt(Math.min(1, lines / max));
    const r = Math.max(4, room * size * (0.3 + 0.7 * intro));
    const cx = slot.x + (x + w / 2 - centerX) * close + (slot.x - centerX) * (zoom - 1);
    const cy =
      slot.y + (y + h / 2 - unit * 1.25 - centerY) * close + (slot.y - centerY) * (zoom - 1) - unit * 15;
    const scale = zoom * (i < first ? 1 + 0.27 * close : 1);
    return [
      {
        g,
        x: cx,
        y: cy,
        r: r * scale,
        room: room * zoom,
        cell: cell * zoom,
        caption: cy + room * zoom * 0.89 + unit * 0.68,
        intro,
      },
    ];
  });
}
