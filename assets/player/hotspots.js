// Rank review candidates using only the history available at the selected date.
function gravityFiles(state) {
  // A review signal, not a claim about quality or complexity.
  return state.entries
    .filter((t) => t.size >= 300 && t.n >= 10)
    .sort((a, b) => b.n * Math.log2(b.size) - a.n * Math.log2(a.size))
    .slice(0, 5);
}

function gravityPanel() {
  openPanel("Black holes");
  const state = stateAt(position(clock).index),
    files = gravityFiles(state);
  $("info").append(
    node(
      "p",
      "Review candidates with at least 300 lines and 10 recorded changes. Ranked by changes × log₂(lines). This does not measure code quality.",
    ),
  );
  if (!files.length) $("info").append(node("p", "No matching files at this date."));
  for (const t of files) {
    const b = node("button", t.path);
    b.prepend(node("small", count(t.size, "line") + " · " + count(t.n, "change")));
    b.onclick = () => explore(t.group, t);
    $("list").append(b);
  }
}

function blackHoles(c, places, state, hits, u) {
  const seen = new Set();
  for (const t of gravityFiles(state)) {
    if (seen.has(t.group)) continue;
    seen.add(t.group);
    const p = places.find((q) => q.g.id === t.group);
    if (!p) continue;
    const x = p.x + p.r * 0.9 + 9 * u,
      y = p.y - p.r * 0.72 - 6 * u;
    c.save();
    c.translate(x, y);
    c.rotate(-0.42);
    dot(c, 0, 0, 7 * u, "#010103");
    c.strokeStyle = "#ffd7ac";
    c.lineWidth = 1;
    c.beginPath();
    c.arc(0, 0, 7 * u, 0, tau);
    c.stroke();
    c.beginPath();
    c.ellipse(0, 0, 14 * u, 3 * u, 0, 0, tau);
    c.stroke();
    c.restore();
    hits.push({ x, y, r: 12 * u, t });
  }
}
