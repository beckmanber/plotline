/** Turns a history into a film: folders to colour, moments worth stopping at, and what to say about them. */
import type { FileLife, History, Move, Tag } from "./history.ts";

export type Group = { name: string; path: string };
export type Chapter = { commit: number; text: string; group?: number };
export type FilmFile = { path: string; group: number; sizes: [number, number][]; moves?: Move[] };
export type Film = {
  title: string;
  commits: number[];
  groups: Group[];
  files: FilmFile[];
  chapters: Chapter[];
};

type Idea = Chapter & { score: number };
/** What one commit did to one folder. `group` is the planet of the file that changed the most. */
type Step = {
  folder: string;
  commit: number;
  plus: number;
  minus: number;
  moved: number;
  born: number;
  gone: number;
  heaviest: number;
  group: number;
};

const MAX_GROUPS = 8;
const peak = (file: FileLife) => Math.max(1, ...file.sizes.map(([, lines]) => lines));
const isAlive = (file: FileLife) => file.sizes.at(-1)![1] >= 0;
const topFolder = (path: string) => (path.includes("/") ? path.slice(0, path.indexOf("/")) : "");
const called = (folder: string) => folder || "the top level";
const number = (n: number) => n.toLocaleString("en-US");
const count = (n: number, noun: string) => `${number(n)} ${noun}${n === 1 ? "" : "s"}`;

/** Top-level folders, opening up one that holds most of the project when there is room for its parts. */
export function groupFiles(files: FileLife[]): { groups: Group[]; of: number[] } {
  const keys = files.map((file) => topFolder(file.path));
  const weigh = () => {
    const weights = new Map<string, number>();
    files.forEach((file, i) => weights.set(keys[i]!, (weights.get(keys[i]!) ?? 0) + peak(file)));
    return [...weights].sort((a, b) => b[1] - a[1]);
  };

  const total = files.reduce((sum, file) => sum + peak(file), 0);
  const opened = new Set([""]);
  for (;;) {
    const weights = weigh();
    const big = weights.find(([key, weight]) => weight > total * 0.55 && !opened.has(key));
    if (!big || weights.length >= MAX_GROUPS) break;
    const [folder] = big;
    opened.add(folder);
    files.forEach((file, i) => {
      if (keys[i] !== folder) return;
      const inside = topFolder(file.path.slice(folder.length + 1));
      if (inside) keys[i] = `${folder}/${inside}`;
    });
  }

  const weights = weigh();
  const named = weights.length > MAX_GROUPS ? weights.slice(0, MAX_GROUPS - 1) : weights;
  const groups = named.map(([path]) => ({ path, name: path || "top level" }));
  if (named.length < weights.length) groups.push({ path: "*", name: "other folders" });
  const index = new Map(named.map(([key], i) => [key, i]));
  return { groups, of: keys.map((key) => index.get(key) ?? groups.length - 1) };
}

/**
 * Lines gained and lost per commit and folder. Folders are the ones of that day: files keep their
 * latest folder in the groups, but the story has to say where they were at the time.
 */
function collectSteps(files: FileLife[], of: number[]): Step[] {
  const steps = new Map<string, Step>();
  files.forEach((file, i) => {
    const touch = (commit: number, folder: string, weight: number) => {
      const id = `${commit}/${folder}`;
      let step = steps.get(id);
      if (!step) {
        step = { folder, commit, plus: 0, minus: 0, moved: 0, born: 0, gone: 0, heaviest: -1, group: 0 };
        steps.set(id, step);
      }
      if (weight > step.heaviest) {
        step.heaviest = weight;
        step.group = of[i]!;
      }
      return step;
    };

    let before = -1;
    let home = topFolder(file.moves[0]?.from ?? file.path);
    for (const [commit, size] of file.sizes) {
      const was = Math.max(0, before);
      const now = Math.max(0, size);
      const move = file.moves.find((m) => m.commit === commit);
      if (move && topFolder(move.to) !== home) {
        touch(commit, home, was).moved -= was;
        home = topFolder(move.to);
        touch(commit, home, was).moved += was;
      }
      const step = touch(commit, home, Math.abs(now - was));
      if (now > was) step.plus += now - was;
      else step.minus += was - now;
      if (before < 0 && size >= 0) step.born++;
      if (before >= 0 && size < 0) step.gone++;
      before = size;
    }
  });
  return [...steps.values()].sort((a, b) => a.commit - b.commit);
}

/** Folders that appeared, emptied, or changed size in one go. */
function folderIdeas(steps: Step[], whole: number): Idea[] {
  const ideas: Idea[] = [];
  const sizes = new Map<string, number>();
  const peaks = new Map<string, number>();
  const byCommit = Map.groupBy(steps, (step) => step.commit);
  const apply = ({ folder, plus, minus, moved }: Step) => {
    const size = (sizes.get(folder) ?? 0) + plus - minus + moved;
    sizes.set(folder, size);
    return size;
  };
  for (const step of steps) peaks.set(step.folder, Math.max(peaks.get(step.folder) ?? 0, apply(step)));
  sizes.clear();

  for (const step of steps) {
    const { folder, commit, group, born, gone, moved } = step;
    const name = called(folder);
    const isNew = !sizes.has(folder);
    const before = sizes.get(folder) ?? 0;
    const after = apply(step);
    const net = step.plus - step.minus;
    const matters = folder && !moved && peaks.get(folder)! > whole * 0.015;
    const say = (score: number, text: string, about = group) =>
      ideas.push({ commit, score, text, group: about });

    if (commit === 0) continue;
    if (isNew) {
      // A folder that arrives through a move is told as a move.
      if (born && matters)
        say(0.06 + peaks.get(folder)! / whole, `${name} appears, with ${count(born, "file")}.`);
    } else if (after <= 0 && gone && matters) {
      const files = gone === 1 ? "file" : count(gone, "file");
      say(0.1 + (before / whole) * 2, `${name} is gone: its last ${files} left.`);
    } else if (net > whole * 0.02) {
      say((net / whole) * 1.6, `${name} grows by ${count(net, "line")} in one step.`);
    } else if (net < -whole * 0.02) {
      const lost = -net;
      const taker = byCommit.get(commit)!.find((o) => o !== step && o.plus - o.minus > lost * 0.6);
      if (taker) {
        const arrived = number(taker.plus - taker.minus);
        say(
          (lost / whole) * 2.5,
          `${count(lost, "line")} leave ${name}, and ${arrived} arrive in ${called(taker.folder)}.`,
          taker.group,
        );
      } else {
        const share = Math.round((lost / Math.max(1, before)) * 100);
        say((lost / whole) * 1.6, `${name} drops ${count(lost, "line")}, ${share}% of what it had.`);
      }
    }
  }
  return ideas;
}

/** Whole folders that changed address, seen through renames. */
function moveIdeas(files: FileLife[], of: number[], whole: number): Idea[] {
  const trips = new Map<string, Move & { group: number; files: number; lines: number }>();
  files.forEach((file, i) => {
    for (const { commit, ...path } of file.moves) {
      const from = topFolder(path.from);
      const to = topFolder(path.to);
      if (from === to) continue;
      const id = `${commit}/${from}/${to}`;
      const trip = trips.get(id) ?? { commit, from, to, group: of[i]!, files: 0, lines: 0 };
      trip.files++;
      trip.lines += Math.max(0, file.sizes.find(([at]) => at === commit)?.[1] ?? 0);
      trips.set(id, trip);
    }
  });
  return [...trips.values()]
    .filter((trip) => trip.files > 1 && trip.lines > whole * 0.02)
    .map(({ commit, from, to, group, files, lines }) => ({
      commit,
      group,
      score: 0.15 + (lines / whole) * 1.5,
      text: `${count(files, "file")} move from ${called(from)} to ${called(to)}.`,
    }));
}

function releaseIdeas(tags: Tag[], commits: number[]): Idea[] {
  const ideas: Idea[] = [];
  for (const { name, time } of tags) {
    const major = /^v?(\d+)\.0(?:\.0)*$/.exec(name)?.[1];
    if (!major || major === "0") continue;
    // The last commit that was already there when the tag was made.
    const commit = commits.findLastIndex((t) => t <= time);
    if (commit > 0) ideas.push({ commit, score: 0.3, text: `Version ${major}.0 is out.` });
  }
  return ideas;
}

function firstAndLast(files: FileLife[], last: number): Chapter[] {
  const first = files.filter((file) => file.sizes[0]![0] === 0);
  const opening = first.length ? `It starts with ${count(first.length, "file")}.` : "The first commit.";
  if (!last) return [{ commit: 0, text: opening }];

  let ending = `${count(files.filter(isAlive).length, "file")} today.`;
  if (first.length > 1) {
    const left = first.filter(isAlive).length;
    const some = left === 0 ? "None" : left === first.length ? "All" : left;
    ending += ` ${some} of the first ${first.length} ${left === 1 ? "is" : "are"} still here.`;
  }
  return [
    { commit: 0, text: opening },
    { commit: last, text: ending },
  ];
}

export function buildFilm(history: History, title: string, maxChapters = 9): Film {
  const { commits, tags } = history;
  const files = history.files.filter((file) => file.sizes.length);
  if (!files.length) throw new Error("No files are left to show after the exclusions.");
  const { groups, of } = groupFiles(files);
  const last = commits.length - 1;
  const whole = files.reduce((sum, file) => sum + peak(file), 0);

  const ideas = [
    ...folderIdeas(collectSteps(files, of), whole),
    ...moveIdeas(files, of, whole),
    ...releaseIdeas(tags, commits),
  ].sort((a, b) => b.score - a.score);

  // Best moments first, as long as they are not on top of each other.
  const chapters = firstAndLast(files, last);
  const gap = Math.max(1, commits[last]! - commits[0]!) * 0.035;
  for (const { score, ...idea } of ideas) {
    if (chapters.length >= maxChapters) break;
    if (chapters.every((c) => Math.abs(commits[c.commit]! - commits[idea.commit]!) > gap))
      chapters.push(idea);
  }

  return {
    title,
    commits,
    groups,
    files: files.map(({ path, sizes, moves }, i) => ({
      path,
      group: of[i]!,
      sizes,
      ...(moves.length ? { moves } : {}),
    })),
    chapters: chapters.sort((a, b) => a.commit - b.commit),
  };
}
