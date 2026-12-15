// Compose a frame for playback, ambient viewing, or export.
// `cargo` holds the files that are travelling in a rocket, so they are not drawn twice.
function paintWorld(c, p, { clock, u, hits, still = false, orbit = clock, ambient = false, cargo }) {
  const { g, x, y, r, room } = p;
  const live = g.live,
    n = live.length;
  hits.push({ x, y, r, g });
  const matrix = p.matrix ?? identity;
  const initialTilt = (g.id % 2 ? 1 : -1) * 0.29;
  const spin = still ? 0 : orbit;
  const inclination = 1 + 0.09 * Math.sin(0.063 * spin + g.id);
  const ct = Math.cos(initialTilt),
    st = Math.sin(initialTilt),
    si = Math.sin(inclination);
  const [nx, ny, nz] = rotate(matrix, st * si, -ct * si, Math.cos(inclination));
  const [ax, ay, az] = rotate(matrix, ct, st, 0);
  const tilt = Math.atan2(nx, -ny),
    projection = nz;
  const phase =
    Math.hypot(nx, ny) < 1e-7 ? Math.atan2(ay, ax) * Math.sign(nz) : Math.atan2(az, ax * -ny + ay * nx);
  c.save();
  c.translate(x, y);
  c.rotate(tilt);
  const radius = r + (room - r) * 0.74,
    minor = radius * projection;
  function ring(front) {
    c.strokeStyle = front ? "#d5d0c770" : "#d5d0c742";
    c.lineWidth = 0.75 * u;
    c.beginPath();
    const lower = front === minor >= 0;
    c.ellipse(0, 0, radius, Math.abs(minor), 0, lower ? 0 : Math.PI, lower ? Math.PI : tau);
    c.stroke();
  }
  if (n) ring(false);
  const moons = [];
  for (const t of live) {
    if (cargo?.has(t.f.id)) continue;
    const a = phase + t.f.seed * tau + spin * (0.066 + 0.026 * t.f.seed);
    const age = clock - eventTimes[t.f.sizes[0][0]];
    const forming = still || !t.f.sizes[0][0] ? 0 : Math.max(0, 1 - age / 0.55) ** 2;
    const scale = 0.89 + 0.2 * ((t.f.seed * 709) % 1) + forming * 0.18;
    const depth = Math.sin(a) * Math.hypot(nx, ny) * radius * scale;
    const perspective = 1 / (1 - depth / (radius * 10));
    const dx = Math.cos(a) * radius * scale * perspective,
      dy = Math.sin(a) * minor * scale * perspective;
    const mr = clamp((1.25 + Math.cbrt(t.size) * 0.32) * u, 1, Math.max(2, r * 0.105));
    moons.push({
      dx,
      dy,
      mr: mr * perspective * (1 - 0.85 * forming),
      t,
      depth,
      visible: depth >= 0 || (!ambient && clock >= holds.at(-1).a && t.f.sizes[0][0] === 0),
    });
  }
  moons.sort((a, b) => a.depth - b.depth);
  function satellites(front) {
    for (const { dx, dy, mr, t, visible } of moons) {
      if (visible !== front) continue;
      if (!front && Math.hypot(dx, dy) < r) continue;
      const recent = clock - eventTimes[t.change] < 0.75 && t.change > 0;
      const original = !ambient && clock >= holds.at(-1).a && lastIndex > 0 && t.f.sizes[0][0] === 0;
      if (original) {
        c.strokeStyle = gold;
        c.lineWidth = u;
        c.beginPath();
        c.arc(dx, dy, mr + 3 * u, 0, tau);
        c.stroke();
      }
      dot(c, dx, dy, mr + 0.7, "#111218");
      dot(c, dx, dy, mr, recent || original ? gold : front ? white : "#b6b6bb");
      hits.push({
        x: x + dx * Math.cos(tilt) - dy * Math.sin(tilt),
        y: y + dy * Math.cos(tilt) + dx * Math.sin(tilt),
        r: Math.max(mr, 6),
        t,
      });
    }
  }
  satellites(false);
  c.rotate(-tilt);
  paintSurface(c, groups[g.id], spin, !n, matrix, r);
  if (!n) {
    c.setLineDash([2, 5]);
    c.strokeStyle = muted;
    c.beginPath();
    c.arc(0, 0, r, 0, tau);
    c.stroke();
    c.setLineDash([]);
  }
  c.rotate(tilt);
  if (n) ring(true);
  satellites(true);
  c.restore();
}

function paintSky(c, w, h, view, u, mobile) {
  c.fillStyle = "#07080b";
  c.fillRect(0, 0, w, h);
  for (const [x, y, s] of stars) {
    if (mobile && s < 0.52) continue;
    c.fillStyle = s > 0.94 ? "#d2d0c693" : s > 0.7 ? "#e3e4ff48" : "#edeaff25";
    const [a, b] = rotate(view.matrix, (x - 0.5) * 2, (y - 0.5) * 2, s * 2 - 1);
    c.fillRect((a * 0.5 + 0.5) * w, (b * 0.5 + 0.5) * h, (s + 0.3) * u, (s + 0.3) * u);
  }
}

// The date, the totals and the sentence of the moment.
function paintStory(c, state, { index, beat }, { x, y, width, room, font, u, ambient }) {
  const folders = state.worlds.filter((g) => g.live.length).length;
  const text = beat.hold
    ? moments[beat.chapter].text
    : count(state.alive, "file") + " in " + count(folders, "folder") + ".";
  const summary = count(state.alive, "file") + "  /  " + count(state.lines, "line");
  const heading = date(index, ambient) + "    ·    " + summary;
  c.save();
  c.globalAlpha = ambient ? 0.59 : 0.78;
  label(c, heading, x, y, Math.max(11, 13 * u), mono, "#bebcb8", "left", room);
  if (!ambient) {
    c.font = font + "px " + serif;
    wrap(c, text, width).forEach((line, i) =>
      label(c, line, x, y + font * 1.35 + i * font * 1.13, font, serif, "#d3cfc7", "left", width),
    );
  }
  c.restore();
}

function draw(c, w, h, clock, options = {}) {
  const { screen = false, still = false, orbit = clock, ambient = false, view = homeView() } = options;
  const mobile = w < 760 || h > w * 1.03,
    u = mobile ? clamp(w / 410, 0.89, 1.2) : clamp(Math.min(w / 1300, h / 740), 0.88, 1.55);
  const m = w * 0.04,
    { index, beat, k } = position(clock),
    state = stateAt(index);
  const chapter = moments[beat.chapter],
    hits = [];
  c.save();
  c.textBaseline = "alphabetic";
  paintSky(c, w, h, view, u, mobile);
  if (!screen) label(c, "plotline   /   " + film.title, m, 52 * u, 17 * u, mono, white, "left", w - 2 * m);
  const railHeight = screen && !ambient ? (w <= 760 ? 48 : 56) : 0;
  const top = mobile ? 80 : Math.max(86, 95 * u),
    bottom = h - railHeight - (screen ? 6 : 30) * u;
  // On screen, the story gives way to the planet you land on and to the ambient view.
  if (!screen || (!landing && !ambient)) {
    const width = mobile ? w - 2 * m : w * 0.81;
    const font = mobile ? 16 * u : 22 * u;
    paintStory(c, state, { index, beat }, { x: m, y: top, width, room: w - 2 * m, font, u, ambient });
  }
  const start = ambient && screen ? Math.min(65, h * 0.12) : top + (mobile ? 63 : 45) * u;
  const area = { x: 0, y: start, w, h: Math.max(80, bottom - start - 12 * u) };
  if (screen) screenArea = area;
  const places = layout(state, area, mobile, u, index, clock, still || ambient);
  const seconds = options.seconds ?? 0;
  let ship = project(places, area, screen ? view : { ...view }, ambient && !still ? seconds : null);
  const landed = screen && landing;
  if (landed) {
    ship = null;
    landingFrame(c, places, w, h - railHeight, hits, u, orbit);
  }
  // The composition guides placement only. The canvas edges are the only crop.
  c.save();
  const routes = !still && !ambient ? journeys(clock) : [];
  const cargo = new Set(routes.flatMap((route) => route.ids));
  for (const p of places) {
    if (landed && !p.intro) continue;
    if (ship && ship.z < p.z) {
      saucer(c, ship, view, seconds, u);
      ship = null;
    }
    c.globalAlpha = p.intro;
    paintWorld(c, p, { clock, u, hits, still, orbit, ambient, cargo });
    c.globalAlpha = 1;
    if (landed) paintPins(c, p, hits);
  }
  if (ship) saucer(c, ship, view, seconds, u);
  if (!places.length)
    label(c, "No active files", area.x + area.w / 2, area.y + area.h / 2, 16 * u, mono, muted, "center");
  if (!landed && !ambient && !still) {
    paintDeletions(c, places, clock, u);
    paintRelease(c, w, h, clock, beat, u);
  }
  if (!landed && film.github) station(c, w, h, u, index, ambient, still, clock);
  if (!landed) for (const route of routes) deliver(c, route, places, clock, u, w);
  const bounds = { x: 5, y: start - 6, w: w - 10, h: bottom - start - 9 };
  if (!landed)
    captions(c, places, bounds, u, mobile, hits, beat.hold ? chapter.group : null, screen && ambient);
  if (!landed && !ambient) blackHoles(c, places, state, hits, u);
  if (!landed && screen && ambient) paintPresence(c, places, u);
  c.restore();
  if (!screen) label(c, "Each planet is a folder. Each moon is a file.", m, bottom, 13 * u, sans, muted);
  if (
    !mobile &&
    !ambient &&
    lastIndex &&
    beat.chapter === moments.length - 1 &&
    state.entries.some((t) => t.size >= 0 && t.f.sizes[0][0] === 0)
  )
    label(c, "Gold rings mark files from day one", w - m, bottom - 5 * u, 13 * u, sans, gold, "right");
  c.restore();
  return hits;
}
