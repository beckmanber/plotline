// Move the saucer independently of the commit timeline.
// A closed path in the same world coordinates as the planets. Visit each
// row in alternating directions. Near and far passes alternate along it.
let course;
function flight(places, seconds, area) {
  // Camera movement never changes the route or the ship's velocity.
  const key = [
    area.w,
    area.h,
    ...places.map((p) => [p.g.id, ...p.center, p.worldRadius].join(",")).sort(),
  ].join("/");
  if (course?.key !== key) course = { key, ...traceCourse(places, area) };
  const { samples, length, speed } = course;
  const distance = (seconds * speed) % length;
  const i = upper(samples, distance, (s) => s.distance);
  const a = samples[i - 1],
    b = samples[i];
  const t = (distance - a.distance) / (b.distance - a.distance);
  return a.xyz.map((v, k) => v + (b.xyz[k] - v) * t);
}

function traceCourse(places, area) {
  const unit = Math.min(area.w, area.h);
  const route = [],
    rows = [];
  for (const p of [...places].sort((a, b) => a.slot.y - b.slot.y)) {
    if (!rows.length || p.slot.y - rows.at(-1)[0].slot.y > p.slot.room * 0.65) rows.push([]);
    rows.at(-1).push(p);
  }
  for (const [i, row] of rows.entries()) {
    row.sort((a, b) => (i % 2 ? b.slot.x - a.slot.x : a.slot.x - b.slot.x));
    route.push(...row);
  }
  const points = [];
  for (const [i, p] of route.entries()) {
    const [x, y, z] = p.center,
      r = p.worldRadius;
    const side = i % 2 ? -1 : 1;
    const d = r + Math.max(unit * 0.075, 22);
    points.push([x, y - 0.38 * r, z + d * side]);
    const next = route[(i + 1) % route.length];
    const [a, b, h] = next.center;
    if (route.length === 1) {
      points.push([x + d, y - 0.34 * d, z], [x, y + 0.3 * r, z - d], [x - d, y + 0.34 * d, z]);
    } else {
      // Lift the connecting arc into the gaps between the orbital planes.
      const horizontal = Math.abs(a - x) > Math.abs(b - y);
      points.push([
        (x + a) / 2 + (horizontal ? 0 : side * d * 0.55),
        (y + b) / 2 + (horizontal ? side * d * 0.55 : 0),
        (z + h) / 2 + side * d * 0.24,
      ]);
    }
  }
  // Distance-based knot spacing keeps velocity continuous at the seam.
  const n = points.length,
    at = (i) => points[(i + n) % n];
  const spans = points.map(([x, y, z], i) => {
    const [a, b, h] = at(i + 1);
    return Math.max(1, Math.hypot(x - a, y - b, z - h));
  });
  const speed = clamp(unit * 0.036, 12, 43);
  function tangent(j, k) {
    return (at(j + 1)[k] - at(j - 1)[k]) / (spans[(j + n - 1) % n] + spans[j % n]);
  }
  const samples = [];
  let length = 0;
  for (let i = 0; i < n; i++) {
    for (let step = i ? 1 : 0; step <= 96; step++) {
      const t = step / 96,
        v = 1 - t;
      const xyz = at(i).map(
        (x, k) =>
          x * v * v * (1 + 2 * t) +
          at(i + 1)[k] * t * t * (1 + 2 * v) +
          spans[i] * t * v * (v * tangent(i, k) - t * tangent(i + 1, k)),
      );
      // Gradually steer around the solid surface, including the wing tips.
      for (const p of places) {
        const offset = xyz.map((x, k) => x - p.center[k]);
        const d = Math.hypot(...offset);
        const gap = p.worldRadius + clamp(area.w * 0.018, 16, 24);
        if (d < gap + 18 && d > 0) {
          const push = d < gap - 18 ? gap - d : (gap + 18 - d) ** 2 / 72;
          for (let k = 0; k < 3; k++) xyz[k] += (offset[k] * push) / d;
        }
      }
      const prev = samples.at(-1);
      if (prev) length += Math.hypot(...xyz.map((v, k) => v - prev.xyz[k]));
      samples.push({ xyz, distance: length });
    }
  }
  return { samples, length, speed };
}

// Revolve a small profile into a hull, canopy and underside. Depth-sort the
// facets and cabin lights so a rotated view can also see the belly.
function saucer(c, ship, view, seconds, u) {
  const bank = 0.17 * Math.cos(seconds * 0.37),
    pitch = 0.22 + 0.1 * Math.sin(seconds * 0.43);
  const cs = Math.cos(bank),
    sn = Math.sin(bank),
    ct = Math.cos(pitch),
    st = Math.sin(pitch);
  function vertex(r, y, a) {
    const x = r * Math.cos(a),
      z = r * Math.sin(a),
      b = y * ct - z * st;
    return rotate(view.matrix, x * cs - b * sn, x * sn + b * cs, y * st + z * ct);
  }
  const rings = [
    [0, -8],
    [4, -7],
    [7, -4],
    [8, -2],
    [16, 0],
    [16, 2],
    [9, 4],
    [5, 5],
    [0, 5],
  ];
  const colors = ["#b5ddd7", "#62888e", "#3a6069", "#d5cdbc", "#5f646e", "#414753", "#a39578", "#ffda99"];
  const faces = [],
    n = 24;
  for (let j = 0; j < n; j++) {
    const a = (tau * j) / n,
      b = (tau * (j + 1)) / n;
    for (let i = 0; i < rings.length - 1; i++) {
      const [r, y] = rings[i],
        [s, h] = rings[i + 1];
      const pts = [vertex(r, y, a), vertex(r, y, b), vertex(s, h, b), vertex(s, h, a)];
      faces.push({ z: pts.reduce((sum, p) => sum + p[2], 0) / 4, pts, color: colors[i] });
    }
    if (j % 3 === 0) {
      const [x, y, z] = vertex(16.4, 1, a + seconds * 0.25);
      faces.push({ x, y, z });
    }
  }
  c.save();
  c.translate(ship.x, ship.y);
  const size = ship.scale * clamp(u, 0.7, 1.4);
  c.scale(size, size);
  c.lineWidth = 0.6;
  for (const f of faces.sort((a, b) => a.z - b.z)) {
    if (!f.pts) {
      dot(c, f.x, f.y, 1.05, "#ffe4ad");
      continue;
    }
    c.fillStyle = c.strokeStyle = f.color;
    c.beginPath();
    for (const [x, y] of f.pts) c.lineTo(x, y);
    c.closePath();
    c.fill();
    c.stroke();
  }
  c.restore();
}
