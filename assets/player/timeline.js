// Map playback time to commits and reconstruct file locations at a given commit.
"use strict";
const $ = (id) => document.getElementById(id);
const data = JSON.parse($("film").textContent);
const systems = data.systems ?? [];
const systemId = Number(window.location?.hash?.match(/^#system-(\d+)$/)?.[1]);
let overview = systems.length > 0 && !systems[systemId],
  landing = null;
const film = systems[systemId] ?? systems[0] ?? data;
const { commits, chapters: moments } = film;
const calm = matchMedia("(prefers-reduced-motion: reduce)");
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(v, b));
const tau = 2 * Math.PI,
  gold = "#ffc38b",
  white = "#f6f1e7",
  muted = "#bcbab6";
const num = new Intl.NumberFormat("en-US");
const count = (n, noun) => num.format(n) + " " + noun + (n === 1 ? "" : "s");
const date = (i, full = false) =>
  new Date(commits[i] * 1000).toLocaleDateString("en-US", {
    month: full ? "short" : "long",
    year: "numeric",
    day: full ? "numeric" : undefined,
    timeZone: "UTC",
  });
const pad = (n) => String(n).padStart(2, "0");
function upper(a, v, key) {
  let lo = 0,
    hi = a.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (key(a[mid]) <= v) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

// A small commit-order component keeps even equal timestamps independently seekable.
const lastIndex = commits.length - 1,
  span = commits[lastIndex] - commits[0];
const times = commits.map((t, i) =>
  span ? ((t - commits[0]) / span) * 0.82 + (0.18 * i) / lastIndex : i / Math.max(1, lastIndex),
);
const beats = [],
  run = Math.min(12, 2 * Math.log2(commits.length + 1));
let LENGTH = 0;
moments.forEach((m, i) => {
  const from = times[moments[i - 1]?.commit ?? 0],
    to = times[m.commit];
  if (i) {
    const b = LENGTH + Math.max(0.8, (to - from) * run);
    beats.push({ a: LENGTH, b, from, to, chapter: i - 1 });
    LENGTH = b;
  }
  const b = LENGTH + Math.max(2.15, m.text.length / 24);
  beats.push({ a: LENGTH, b, from: to, to, chapter: i, hold: true });
  LENGTH = b;
});
const holds = beats.filter((b) => b.hold);
function position(clock) {
  const beat = beats.find((b) => clock < b.b) ?? beats.at(-1);
  const k = clamp((clock - beat.a) / (beat.b - beat.a));
  const t = beat.from + (beat.to - beat.from) * k;
  const index = beat.hold ? moments[beat.chapter].commit : upper(times, t + 1e-12, (x) => x) - 1;
  return { beat, k, index };
}

function instant(index) {
  const t = times[index],
    beat = beats.find((b) => b.to >= t);
  return beat.hold ? beat.a : beat.a + ((beat.b - beat.a) * (t - beat.from)) / (beat.to - beat.from);
}

function hash(s) {
  let h = 2166136261;
  for (const ch of s) h = Math.imul(h ^ ch.codePointAt(0), 16777619);
  return h >>> 0;
}

function random(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

const groups = film.groups.map((g, id) => ({ ...g, id }));
const homes = new Map(groups.map((g) => [g.path, g.id]));
function home(path, fallback) {
  let folder = path.slice(0, Math.max(0, path.lastIndexOf("/")));
  while (folder && !homes.has(folder) && folder.includes("/"))
    folder = folder.slice(0, folder.lastIndexOf("/"));
  if (homes.has(folder)) return homes.get(folder);
  if (groups.length >= 8) return homes.get("*") ?? fallback;
  const id = groups.length;
  groups.push({ path: folder, name: folder || "top level", id });
  homes.set(folder, id);
  return id;
}

const files = film.files.map((file, id) => {
  const moves = (file.moves ?? []).map((m) => ({
    ...m,
    source: home(m.from, file.group),
    target: home(m.to, file.group),
  }));
  return { ...file, id, moves, seed: hash(file.path) / 4294967296 };
});
function snapshot(index) {
  const worlds = groups.map((g) => ({ ...g, live: [], lost: [], lines: 0 }));
  const entries = [];
  let lines = 0,
    alive = 0;
  for (const f of files) {
    const n = upper(f.sizes, index, (s) => s[0]);
    if (!n) continue;
    const [change, size] = f.sizes[n - 1],
      j = upper(f.moves, index, (m) => m.commit);
    const move = f.moves[j - 1],
      future = f.moves[j];
    const path = future?.from ?? f.path,
      group = future?.source ?? f.group;
    const item = { f, path, group, size, n, change, move };
    entries.push(item);
    const world = worlds[group];
    if (size < 0) world.lost.push(item);
    else {
      world.live.push(item);
      world.lines += size;
      lines += size;
      alive++;
    }
  }
  return { worlds, entries, alive, lines };
}

// Compare sizes to a stable measure for the whole film, including one-folder projects.
const peakLines = files.reduce((total, f) => total + f.sizes.reduce((n, s) => Math.max(n, s[1]), 0), 0);
const eventTimes = commits.map((_, i) => instant(i));
let cachedIndex, cachedState;
function stateAt(index) {
  if (index !== cachedIndex) {
    cachedState = snapshot(index);
    cachedIndex = index;
  }
  return cachedState;
}
