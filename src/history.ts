/** Reads a git history and turns it into the size of every file over time. */
import { spawn } from "node:child_process";
import { matchesGlob } from "node:path";

type Change = { path: string; from?: string; added: number; removed: number; binary: boolean };
export type Commit = { hash: string; time: number; files: Change[] };
export type Move = { commit: number; from: string; to: string };
/** One file through all its renames. `sizes` is [commit index, lines], and -1 lines means deleted. */
export type FileLife = { path: string; sizes: [number, number][]; moves: Move[] };
export type Tag = { name: string; time: number };
export type History = { commits: number[]; files: FileLife[]; tags: Tag[] };

const GIT_FLAGS = [
  "diff.renames=true",
  "diff.renameLimit=2000",
  "log.showSignature=false",
  "core.quotePath=false",
].flatMap((setting) => ["-c", setting]);
const HEADER = "\x01";

async function* git(repo: string, args: string[]): AsyncGenerator<string> {
  const child = spawn("git", ["-C", repo, ...GIT_FLAGS, ...args], { stdio: ["ignore", "pipe", "pipe"] });
  let problem = "";
  child.stderr.setEncoding("utf8").on("data", (text: string) => {
    problem = (problem + text).slice(-2000);
  });
  const done = new Promise<number | null>((resolve, reject) => {
    child.on("error", reject);
    child.on("close", resolve);
  });
  done.catch(() => {});
  for await (const chunk of child.stdout.setEncoding("utf8")) yield chunk as string;
  if ((await done) !== 0) throw new Error(problem.trim().replace(/^fatal: /, "") || "git failed");
}

async function gitText(repo: string, args: string[]): Promise<string> {
  let text = "";
  for await (const chunk of git(repo, args)) text += chunk;
  return text;
}

/** Splits `git log --numstat -z` into commits. With -z, a rename is "added removed (empty)", old path, new path. */
export async function* parseLog(chunks: AsyncIterable<string>): AsyncGenerator<Commit> {
  let rest = "";
  let commit: Commit | undefined;
  let rename: { added: string; removed: string; from?: string } | undefined;

  const change = (added: string, removed: string, path: string, from?: string) =>
    commit!.files.push({
      path,
      ...(from ? { from } : {}),
      added: Number(added) || 0,
      removed: Number(removed) || 0,
      binary: added === "-",
    });

  for await (const chunk of chunks) {
    const tokens = (rest + chunk).split("\0");
    rest = tokens.pop()!;
    for (let token of tokens) {
      if (rename) {
        if (rename.from === undefined) rename.from = token;
        else {
          change(rename.added, rename.removed, token, rename.from);
          rename = undefined;
        }
        continue;
      }
      token = token.replace(/^\n+/, "");
      if (token.startsWith(HEADER)) {
        if (commit) yield commit;
        const end = token.indexOf("\n");
        const [hash, time] = token.slice(1, end < 0 ? undefined : end).split(" ");
        commit = { hash: hash!, time: Number(time), files: [] };
        token = end < 0 ? "" : token.slice(end).replace(/^\n+/, "");
      }
      const stat = /^(\d+|-)\t(\d+|-)\t([\s\S]*)$/.exec(token);
      if (!stat) continue;
      if (stat[3]) change(stat[1]!, stat[2]!, stat[3]);
      else rename = { added: stat[1]!, removed: stat[2]! };
    }
  }
  if (commit) yield commit;
}

/** Files that say little about the work: generated, vendored or locked. */
export const DEFAULT_EXCLUDES = [
  "package-lock.json",
  "npm-shrinkwrap.json",
  "yarn.lock",
  "pnpm-lock.yaml",
  "uv.lock",
  "poetry.lock",
  "Cargo.lock",
  "composer.lock",
  "Gemfile.lock",
  "go.sum",
  "*.min.js",
  "*.min.css",
  "*.map",
  "*.snap",
  "*.svg",
  "node_modules/**",
  "vendor/**",
  "dist/**",
].map((glob) => `**/${glob}`);

export async function readHistory(
  repo: string,
  options: { branch?: string; exclude?: string[] } = {},
): Promise<History> {
  const branch = options.branch ?? "HEAD";
  if (branch.startsWith("-")) throw new Error("A branch name cannot start with a dash.");
  await gitText(repo, ["rev-parse", "--git-dir"]);
  await gitText(repo, ["rev-parse", "--verify", "--quiet", "--end-of-options", `${branch}^{commit}`]).catch(
    () => {
      throw new Error(`There are no commits on ${branch}.`);
    },
  );
  // First parent only: what landed on this branch, when it landed. Merges count as one step.
  const walk = ["log", "--reverse", "--first-parent", "-m", "-z"];
  const log = git(repo, [
    ...walk,
    "--numstat",
    "--no-ext-diff",
    "--no-textconv",
    "--format=%x01%H %ct",
    branch,
    "--",
  ]);
  // numstat does not say whether an emptied file was deleted, so deletions are asked for apart.
  const [deleted, tags] = await Promise.all([
    gitText(repo, [...walk, "--diff-filter=D", "--name-only", "--format=%x01%H", branch, "--"]).then(
      parseDeletions,
    ),
    readTags(repo),
  ]);

  const commits: number[] = [];
  const files: FileLife[] = [];
  const byPath = new Map<string, FileLife>();
  for await (const { hash, time, files: changes } of parseLog(log)) {
    // Clocks on contributors' machines go wrong, and time only moves forward in the film.
    const index = commits.push(Math.max(time, commits.at(-1) ?? 0)) - 1;
    // Take every renamed file off its old path first, so two files can swap names.
    const renamed = new Map(changes.filter((c) => c.from).map((c) => [c, byPath.get(c.from!)]));
    for (const { from } of renamed.keys()) byPath.delete(from!);
    for (const change of changes) {
      const { path, from, added, removed, binary } = change;
      let file = renamed.get(change) ?? byPath.get(path);
      if (!file) files.push((file = { path, sizes: [], moves: [] }));
      if (from) file.moves.push({ commit: index, from, to: path });
      file.path = path;
      const before = Math.max(0, file.sizes.at(-1)?.[1] ?? 0);
      const lines = binary ? 0 : Math.max(0, before + added - removed);
      file.sizes.push([index, deleted.has(`${hash}\0${path}`) ? -1 : lines]);
      byPath.set(path, file);
    }
  }

  const keep = matcher([...DEFAULT_EXCLUDES, ...(options.exclude ?? [])]);
  return { commits, files: files.filter((f) => keep(f.path)).map((f) => forget(f, keep)), tags };
}

function matcher(excludes: string[]): (path: string) => boolean {
  const verdicts = new Map<string, boolean>();
  return (path) => {
    let verdict = verdicts.get(path);
    if (verdict === undefined) {
      verdict = !excludes.some((glob) => matchesGlob(path, glob));
      verdicts.set(path, verdict);
    }
    return verdict;
  };
}

/** A file that came out of an excluded path starts its life the day it left, so the old name is never told. */
function forget(file: FileLife, keep: (path: string) => boolean): FileLife {
  const left = file.moves.findLast((move) => !keep(move.from));
  if (!left) return file;
  return {
    ...file,
    sizes: file.sizes.filter(([commit]) => commit >= left.commit),
    moves: file.moves.filter((move) => move.commit > left.commit),
  };
}

/** Every deletion as "hash, NUL, path". */
function parseDeletions(text: string): Set<string> {
  const deleted = new Set<string>();
  let hash = "";
  for (let token of text.split("\0")) {
    token = token.replace(/^\n+/, "");
    if (token.startsWith(HEADER)) {
      const end = token.indexOf("\n");
      hash = token.slice(1, end < 0 ? undefined : end);
      token = end < 0 ? "" : token.slice(end).replace(/^\n+/, "");
    }
    if (token) deleted.add(`${hash}\0${token}`);
  }
  return deleted;
}

async function readTags(repo: string): Promise<Tag[]> {
  const text = await gitText(repo, [
    "for-each-ref",
    "refs/tags",
    "--format=%(refname:short)%09%(creatordate:unix)",
  ]);
  return text
    .split("\n")
    .filter(Boolean)
    .map((line) => {
      const [name, time] = line.split("\t");
      return { name: name!, time: Number(time) };
    });
}
