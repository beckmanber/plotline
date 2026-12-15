// Zoom into a folder and map subdirectories to selectable surface markers.
function folderParts(world, path) {
  const prefix = path ? path + "/" : "",
    parts = new Map();
  for (const t of world.live) {
    if (!t.path.startsWith(prefix)) continue;
    const tail = t.path.slice(prefix.length),
      i = tail.indexOf("/");
    const name = i < 0 ? "" : tail.slice(0, i);
    if (!parts.has(name)) parts.set(name, []);
    parts.get(name).push(t);
  }
  return [...parts].sort((a, b) => b[1].length - a[1].length);
}
function land(id, path = groups[id].path === "*" ? "" : groups[id].path) {
  const same = landing?.id === id;
  if (!ambient) seek(clock);
  wheelGoal = null;
  landing = { id, path, view: homeView(), progress: calm.matches || same ? 1 : 0 };
  $("leave").hidden = false;
  $("tip").hidden = true;
  dirty = true;
}
function leave() {
  if (landing) wheelGoal = null;
  landing = null;
  $("leave").hidden = true;
  dirty = true;
}
function landingFrame(c, places, w, h, hits, u, t) {
  const p = places.find((p) => p.g.id === landing.id);
  if (!p) return;
  const mobile = w < 690,
    base = Math.min(w * (mobile ? 0.325 : 0.215), h * (mobile ? 0.23 : 0.305));
  const ox = mobile ? w / 2 : w * 0.34,
    oy = mobile ? h * 0.325 : h * 0.48;
  const lens = landing.view;
  const span = 2 * base;
  landing.area = { x: ox - base, y: oy - base, w: span, h: span };
  const r = base * lens.zoom;
  const x = ox + span * lens.panX,
    y = oy + span * lens.panY;
  const k = smooth(landing.progress),
    ratio = 1 + (r / p.r - 1) * k;
  const px = p.x,
    py = p.y;
  for (const q of places) {
    q.x = px + (x - px) * k + (q.x - px) * ratio;
    q.y = py + (y - py) * k + (q.y - py) * ratio;
    q.r *= ratio;
    q.room *= ratio;
    if (p !== q) q.intro *= 1 - k;
  }
  p.room = p.room * (1 - k) + r * 1.26 * k;
  if (k < 1) return;
  const path = landing.path,
    parts = folderParts(p.g, path);
  p.g = { ...p.g, live: parts.flatMap((a) => a[1]) };
  const left = mobile ? w * 0.08 : w * 0.64,
    top = mobile ? h * 0.62 : h * 0.25;
  const width = mobile ? w * 0.84 : w * 0.3;
  label(c, path || p.g.name, left, top, 20 * u, mono, white, "left", width);
  const limit = Math.max(1, Math.floor((h - top - 110) / 40));
  for (const [[name, items], i] of parts.slice(0, limit).map((v, i) => [v, i])) {
    const cy = top + 37 + 40 * i;
    const a = (i + 0.6) * 2.4 + t * 0.026,
      d = r * 0.67 * Math.sqrt((i + 1) / Math.max(1, Math.min(parts.length, limit)));
    const pin = {
      x: x + d * Math.cos(a),
      y: y + d * Math.sin(a),
      r: 13,
      folder: name,
      items,
      g: p.g,
      index: i,
    };
    if (name) p.pins = (p.pins ?? []).concat(pin);
    label(
      c,
      name ? pad(i + 1) + "  " + name + "/" : "Direct files",
      left,
      cy,
      14 * u,
      mono,
      white,
      "left",
      width - 42,
    );
    label(c, String(items.length), left + width, cy, 13 * u, mono, muted, "right");
    hits.push({ ...pin, x: left + width / 2, y: cy - 4, label: true, width, height: 37 });
  }
  const y0 = top + 37 + Math.min(parts.length, limit) * 40;
  label(c, "Browse all files →", left, y0, 14 * u, mono, gold);
  hits.push({ x: left + width / 2, y: y0 - 5, label: true, width, height: 36, browse: true, g: p.g });
}
function paintPins(c, p, hits) {
  for (const pin of p.pins ?? []) {
    dot(c, pin.x, pin.y, 12, "#12141bd9");
    label(c, pad(pin.index + 1), pin.x, pin.y + 4, 11, mono, gold, "center");
    hits.push(pin);
  }
}
