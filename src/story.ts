/** Turns a history into a film: folders to colour, moments worth stopping at, and what to say about them. */
import type { FileLife, History } from "./history.ts";

export type Group = { name: string; path: string };
export type Chapter = { commit: number; text: string; group?: number };
export type Film = {
  title: string;
  commits: number[];
  groups: Group[];
  files: { path: string; group: number; sizes: [number, number][] }[];
  chapters: Chapter[];
};

const MAX_GROUPS = 8;
const peak = (f: FileLife) => Math.max(1, ...f.sizes.map((s) => s[1]));
const number = (n: number) => n.toLocaleString("en-US");
const count = (n: number, one: string) => `${number(n)} ${one}${n === 1 ? "" : "s"}`;

/** Top-level folders, opening up one that holds most of the project when there is room for its parts. */
export function groupFiles(files: FileLife[]): { groups: Group[]; of: number[] } {
  const key = files.map((f) => (f.path.includes("/") ? f.path.slice(0, f.path.indexOf("/")) : ""));
  const weigh = () => {
    const w = new Map<string, number>();
    files.forEach((f, i) => w.set(key[i]!, (w.get(key[i]!) ?? 0) + peak(f)));
    return [...w].sort((a, b) => b[1] - a[1]);
  };
  const settled = new Set([""]);
  for (;;) {
    const weights = weigh(), total = weights.reduce((n, [, w]) => n + w, 0);
    const big = weights.find(([k, w]) => w > total * 0.55 && !settled.has(k));
    if (!big || weights.length >= MAX_GROUPS) break;
    const folder = big[0], next = files.map((f, i) => {
      if (key[i] !== folder) return key[i]!;
      const rest = f.path.slice(folder.length + 1), slash = rest.indexOf("/");
      return slash < 0 ? folder : `${folder}/${rest.slice(0, slash)}`;
    });
    settled.add(folder);
    next.forEach((k, i) => { key[i] = k; });
  }
  const weights = weigh();
  const named = weights.length > MAX_GROUPS ? weights.slice(0, MAX_GROUPS - 1) : weights;
  const groups = named.map(([path]) => ({ path, name: path || "top level" }));
  if (named.length < weights.length) groups.push({ path: "*", name: "other folders" });
  const index = new Map(named.map(([k], i) => [k, i]));
  return { groups, of: key.map((k) => index.get(k) ?? groups.length - 1) };
}

export function buildFilm(history: History, title: string, maxChapters = 9): Film {
  const files = history.files.filter((f) => f.sizes.length);
  if (!files.length) throw new Error("No files are left to show after the exclusions.");
  const { groups, of } = groupFiles(files);
  const { commits } = history, last = commits.length - 1;

  // Per commit and folder: lines gained and lost. Folders are the ones of that day, because files
  // keep their latest folder on the map but the story has to say where they were at the time.
  const folder = (path: string) => (path.includes("/") ? path.slice(0, path.indexOf("/")) : "");
  const called = (name: string) => name || "the top level";
  type Step = { folder: string; commit: number; plus: number; minus: number; moved: number; born: number; gone: number; heaviest: number; group: number };
  const gained = new Map<string, Step>();
  files.forEach((f, i) => {
    let before = -1, home = folder(f.moves[0]?.from ?? f.path);
    const step = (commit: number, name: string, weight: number) => {
      const id = `${commit}/${name}`;
      const s = gained.get(id) ?? { folder: name, commit, plus: 0, minus: 0, moved: 0, born: 0, gone: 0, heaviest: -1, group: 0 };
      if (weight > s.heaviest) { s.heaviest = weight; s.group = of[i]!; }
      gained.set(id, s);
      return s;
    };
    for (const [commit, size] of f.sizes) {
      const was = Math.max(0, before), now = Math.max(0, size);
      const move = f.moves.find((m) => m.commit === commit);
      if (move && folder(move.to) !== home) {
        step(commit, home, was).moved -= was;
        home = folder(move.to);
        step(commit, home, was).moved += was;
      }
      const s = step(commit, home, Math.abs(now - was));
      if (now > was) s.plus += now - was; else s.minus += was - now;
      if (before < 0 && size >= 0) s.born++;
      if (before >= 0 && size < 0) s.gone++;
      before = size;
    }
  });
  const steps = [...gained.values()].sort((a, b) => a.commit - b.commit);
  const size = new Map<string, number>(), top = new Map<string, number>();
  const apply = (s: Step) => { const n = (size.get(s.folder) ?? 0) + s.plus - s.minus + s.moved; size.set(s.folder, n); return n; };
  for (const s of steps) top.set(s.folder, Math.max(top.get(s.folder) ?? 0, apply(s)));
  // The weight of the whole project, as the land it takes on the map.
  const whole = files.reduce((n, f) => n + peak(f), 0);

  type Idea = Chapter & { score: number };
  const ideas: Idea[] = [];
  size.clear();
  const say = (commit: number, score: number, text: string, group?: number) => ideas.push({ commit, score, text, ...(group === undefined ? {} : { group }) });
  const byCommit = new Map<number, Step[]>();
  for (const s of steps) byCommit.set(s.commit, [...(byCommit.get(s.commit) ?? []), s]);
  for (const s of steps) {
    const name = called(s.folder), isNew = !size.has(s.folder), before = size.get(s.folder) ?? 0, after = apply(s), net = s.plus - s.minus;
    if (s.commit === 0) continue;
    if (isNew) {
      // A folder that arrives through a move is told as a move.
      if (s.folder && s.born && !s.moved && top.get(s.folder)! > whole * 0.015) say(s.commit, 0.06 + top.get(s.folder)! / whole, `${name} appears, with ${count(s.born, "file")}.`, s.group);
    } else if (s.folder && after <= 0 && s.gone && !s.moved && top.get(s.folder)! > whole * 0.015) {
      say(s.commit, 0.1 + (before / whole) * 2, `${name} is gone: its last ${s.gone === 1 ? "file" : count(s.gone, "file")} left.`, s.group);
    } else if (Math.abs(net) > whole * 0.02) {
      const taker = net < 0 && byCommit.get(s.commit)!.find((o) => o !== s && o.plus - o.minus > -net * 0.6);
      if (taker) say(s.commit, (-net / whole) * 2.5, `${count(-net, "line")} leave ${name}, and ${number(taker.plus - taker.minus)} arrive in ${called(taker.folder)}.`, taker.group);
      else say(s.commit, (Math.abs(net) / whole) * 1.6, net > 0
        ? `${name} grows by ${count(net, "line")} in one step.`
        : `${name} drops ${count(-net, "line")}, ${Math.round((-net / Math.max(1, before)) * 100)}% of what it had.`, s.group);
    }
  }
  // Whole folders that changed address, seen through renames.
  const moves = new Map<string, { commit: number; from: string; to: string; group: number; files: number; lines: number }>();
  files.forEach((f, i) => {
    for (const m of f.moves) {
      const from = folder(m.from), to = folder(m.to);
      if (from === to) continue;
      const id = `${m.commit}/${from}/${to}`, move = moves.get(id) ?? { commit: m.commit, from, to, group: of[i]!, files: 0, lines: 0 };
      move.files++;
      move.lines += Math.max(0, f.sizes.find((s) => s[0] === m.commit)?.[1] ?? 0);
      moves.set(id, move);
    }
  });
  for (const m of moves.values()) if (m.files > 1 && m.lines > whole * 0.02) say(m.commit, 0.15 + (m.lines / whole) * 1.5, `${count(m.files, "file")} move from ${called(m.from)} to ${called(m.to)}.`, m.group);
  for (const tag of history.tags) {
    const version = /^v?(\d+)\.0(?:\.0)*$/.exec(tag.name);
    if (!version || version[1] === "0") continue;
    let commit = commits.findIndex((t) => t > tag.time) - 1;
    if (commit < -1) commit = last;
    if (commit > 0) say(commit, 0.3, `Version ${version[1]}.0 is out.`);
  }

  const span = Math.max(1, commits[last]! - commits[0]!);
  const first = new Set(files.filter((f) => f.sizes[0]![0] === 0));
  const left = [...first].filter((f) => f.sizes.at(-1)![1] >= 0).length;
  const alive = files.filter((f) => f.sizes.at(-1)![1] >= 0).length;
  const chapters: Chapter[] = [{ commit: 0, text: first.size ? `It starts with ${count(first.size, "file")}.` : "The first commit." }];
  if (last > 0) {
    const ending = first.size ? ` ${left === 0 ? "None" : left === first.size ? "All" : left} of the first ${first.size} ${left === 1 ? "is" : "are"} still here.` : "";
    chapters.push({ commit: last, text: `${count(alive, "file")} today.${first.size > 1 ? ending : ""}` });
  }
  // Best moments first, as long as they are not on top of each other.
  for (const idea of ideas.sort((a, b) => b.score - a.score)) {
    if (chapters.length >= maxChapters) break;
    if (chapters.every((c) => Math.abs(commits[c.commit]! - commits[idea.commit]!) > span * 0.035)) {
      chapters.push({ commit: idea.commit, text: idea.text, ...(idea.group === undefined ? {} : { group: idea.group }) });
    }
  }
  return {
    title, commits, groups, files: files.map((f, i) => ({ path: f.path, group: of[i]!, sizes: f.sizes })),
    chapters: chapters.sort((a, b) => a.commit - b.commit),
  };
}
