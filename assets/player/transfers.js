// Group actual Git moves into rocket journeys.
// Each real folder change gets a film-time route, even if the player skips
// the exact commit between frames. Group a batch of renames into one load.
const duration = 1.85;
const shipments = new Map();
for (const file of files)
  for (const m of file.moves) {
    if (m.source === m.target) continue;
    const key = [m.commit, m.source, m.target].join("/");
    if (!shipments.has(key)) shipments.set(key, { ...m, start: eventTimes[m.commit], ids: [] });
    shipments.get(key).ids.push(file.id);
  }
const schedule = [...shipments.values()].sort((a, b) => a.start - b.start);
function journeys(time) {
  return schedule.slice(
    upper(schedule, time - duration, (r) => r.start),
    upper(schedule, time, (r) => r.start),
  );
}

function deliver(c, route, places, time, u, w) {
  const a = places.find((p) => p.g.id === route.source),
    b = places.find((p) => p.g.id === route.target);
  if (!a || !b) return;
  const dx = b.x - a.x,
    dy = b.y - a.y,
    d = Math.hypot(dx, dy) || 1;
  const f = smooth((time - route.start) / duration),
    lift = Math.min(d * 0.36, 120 * u);
  const x0 = a.x + (dx / d) * Math.min(a.r, d * 0.3),
    y0 = a.y + (dy / d) * Math.min(a.r, d * 0.3);
  const x1 = b.x - (dx / d) * Math.min(b.r, d * 0.3),
    y1 = b.y - (dy / d) * Math.min(b.r, d * 0.3);
  const mx = (x0 + x1) / 2 - (dy / d) * lift,
    my = (y0 + y1) / 2 + (dx / d) * lift;
  const x = (1 - f) ** 2 * x0 + 2 * f * (1 - f) * mx + f * f * x1,
    y = (1 - f) ** 2 * y0 + 2 * f * (1 - f) * my + f * f * y1;
  const angle = Math.atan2((1 - f) * (my - y0) + f * (y1 - my), (1 - f) * (mx - x0) + f * (x1 - mx));
  c.save();
  c.beginPath();
  c.moveTo(x0, y0);
  c.quadraticCurveTo(mx, my, x1, y1);
  c.strokeStyle = "#ffc38b88";
  c.lineWidth = u;
  c.setLineDash([3 * u, 5 * u]);
  c.stroke();
  c.setLineDash([]);
  c.shadowColor = "#000";
  c.shadowBlur = 5;
  if (Math.abs(dy) > Math.abs(dx)) {
    const side = x > w / 2 ? -1 : 1;
    label(
      c,
      count(route.ids.length, "file"),
      x + side * 18 * u,
      y + 4 * u,
      12 * u,
      mono,
      gold,
      side < 0 ? "right" : "left",
    );
  } else label(c, count(route.ids.length, "file"), x, y - 16 * u, 12 * u, mono, gold, "center");
  c.translate(x, y);
  c.rotate(angle);
  c.scale(u, u);
  const seconds = time - route.start,
    phase = seconds / duration;
  // A streamline hull with a small brass porthole and twin copper fins.
  const taper = Math.min(1, phase * 16, (1 - phase) * 16);
  c.globalAlpha = taper;
  for (let j = 1; j <= 10; j++) {
    c.globalAlpha = taper * (1 - j / 21) * 0.75;
    dot(c, -12 - j * 1.9, Math.sin(seconds * 6 - j * 0.45) * j * 0.075, 1.35 - j * 0.045, "#f0ac64");
  }
  c.globalAlpha = taper;
  c.fillStyle = "#c57749";
  c.beginPath();
  c.moveTo(-2, 0);
  c.lineTo(-13, -9);
  c.lineTo(-11, 0);
  c.lineTo(-13, 9);
  c.closePath();
  c.fill();
  c.fillStyle = "#e3decd";
  c.beginPath();
  c.moveTo(14, 0);
  c.quadraticCurveTo(6, -7, -10, -4);
  c.lineTo(-10, 4);
  c.quadraticCurveTo(6, 7, 14, 0);
  c.fill();
  dot(c, 3, 0, 3, "#ba8756");
  dot(c, 3, 0, 2, "#202936");
  c.fillStyle = "#ffd292";
  c.fillRect(-14, -2, 4, 4);
  c.restore();
}
