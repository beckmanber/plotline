/** Reads a git history and turns it into the size of every file over time. */
import { spawn } from "node:child_process";
import { matchesGlob } from "node:path";

export type Commit = { hash: string; time: number; files: { path: string; from?: string; added: number; removed: number; binary: boolean }[] };
/** One file through all its renames. `sizes` is [commit index, lines], and -1 lines means deleted. */
export type FileLife = { path: string; sizes: [number, number][]; moves: { commit: number; from: string; to: string }[] };
export type History = { commits: number[]; files: FileLife[]; tags: { name: string; time: number }[] };

const GIT_FLAGS = ["-c", "diff.renames=true", "-c", "diff.renameLimit=2000", "-c", "log.showSignature=false", "-c", "core.quotePath=false"];
const HEADER = "\x01";

async function* git(repo: string, args: string[]): AsyncGenerator<string> {
  const child = spawn("git", ["-C", repo, ...GIT_FLAGS, ...args], { stdio: ["ignore", "pipe", "pipe"] });
  let problem = "";
  child.stderr.setEncoding("utf8").on("data", (d: string) => { problem = (problem + d).slice(-2000); });
  const done = new Promise<number | null>((resolve, reject) => { child.on("error", reject); child.on("close", resolve); });
  done.catch(() => {});
  for await (const chunk of child.stdout.setEncoding("utf8")) yield chunk as string;
  if ((await done) !== 0) throw new Error(problem.trim().replace(/^fatal: /, "") || "git failed");
}

/** Splits `git log --numstat -z` into commits. With -z, a rename is "added removed (empty)", old path, new path. */
export async function* parseLog(chunks: AsyncIterable<string>): AsyncGenerator<Commit> {
  let rest = "", commit: Commit | undefined;
  let rename: { added: string; removed: string; from?: string } | undefined;
  const change = (added: string, removed: string, path: string, from?: string) =>
    commit!.files.push({ path, ...(from ? { from } : {}), added: Number(added) || 0, removed: Number(removed) || 0, binary: added === "-" });
  for await (const chunk of chunks) {
    const tokens = (rest + chunk).split("\0");
    rest = tokens.pop()!;
    for (let token of tokens) {
      if (rename) {
        if (rename.from === undefined) rename.from = token;
        else { change(rename.added, rename.removed, token, rename.from); rename = undefined; }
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
export const DEFAULT_EXCLUDES = ["**/package-lock.json", "**/npm-shrinkwrap.json", "**/yarn.lock", "**/pnpm-lock.yaml", "**/uv.lock", "**/poetry.lock", "**/Cargo.lock",
  "**/composer.lock", "**/Gemfile.lock", "**/go.sum", "**/*.min.js", "**/*.min.css", "**/*.map", "**/*.snap", "**/*.svg", "**/node_modules/**", "**/vendor/**", "**/dist/**"];

export async function readHistory(repo: string, options: { branch?: string; exclude?: string[] } = {}): Promise<History> {
  const branch = options.branch ?? "HEAD";
  if (branch.startsWith("-")) throw new Error("A branch name cannot start with a dash.");
  const excludes = [...DEFAULT_EXCLUDES, ...(options.exclude ?? [])];
  const verdicts = new Map<string, boolean>();
  const keep = (path: string) => {
    if (!verdicts.has(path)) verdicts.set(path, !excludes.some((glob) => matchesGlob(path, glob)));
    return verdicts.get(path)!;
  };
  // First parent only: what landed on this branch, when it landed. Merges count as one step.
  const log = git(repo, ["log", "--reverse", "--first-parent", "-m", "--numstat", "-z", "--no-ext-diff", "--no-textconv", "--format=%x01%H %ct", branch, "--"]);
  const commits: number[] = [], indexOf = new Map<string, number>(), all: FileLife[] = [], alive = new Map<string, FileLife>();
  for await (const commit of parseLog(log)) {
    // Clocks on contributors' machines go wrong, and time only moves forward on the map.
    const index = commits.push(Math.max(commit.time, commits.at(-1) ?? 0)) - 1;
    indexOf.set(commit.hash, index);
    const moves = new Map(commit.files.filter((f) => f.from).map((f) => [f, alive.get(f.from!)]));
    for (const f of moves.keys()) alive.delete(f.from!);
    for (const f of commit.files) {
      let file = moves.get(f) ?? alive.get(f.path);
      if (!file) all.push(file = { path: f.path, sizes: [], moves: [] });
      if (f.from) file.moves.push({ commit: index, from: f.from, to: f.path });
      file.path = f.path;
      const before = Math.max(0, file.sizes.at(-1)?.[1] ?? 0);
      file.sizes.push([index, f.binary ? 0 : Math.max(0, before + f.added - f.removed)]);
      alive.set(f.path, file);
    }
  }
  if (!commits.length) throw new Error("This branch has no commits.");
  // numstat does not say whether an emptied file was deleted, so ask git once for every deletion.
  let deletions = "";
  for await (const chunk of git(repo, ["log", "--reverse", "--first-parent", "-m", "--diff-filter=D", "--name-only", "-z", "--format=%x01%H", branch, "--"])) deletions += chunk;
  const deleted = new Set<string>();
  let at = -1;
  for (let token of deletions.split("\0")) {
    token = token.replace(/^\n+/, "");
    if (token.startsWith(HEADER)) {
      const [hash, ...path] = token.slice(1).split("\n");
      at = indexOf.get(hash!) ?? -1;
      token = path.join("\n").replace(/^\n+/, "");
    }
    if (token) deleted.add(`${at}\0${token}`);
  }
  for (const file of all) for (const size of file.sizes) if (deleted.has(`${size[0]}\0${file.path}`)) size[1] = -1;
  return { commits, files: all.filter((f) => keep(f.path)).map((f) => forget(f, keep)), tags: await readTags(repo) };
}

/** A file that came out of an excluded path starts its life the day it left, so the old name is never told. */
function forget(file: FileLife, keep: (path: string) => boolean): FileLife {
  const left = file.moves.findLast((m) => !keep(m.from));
  if (!left) return file;
  return { ...file, sizes: file.sizes.filter(([commit]) => commit >= left.commit), moves: file.moves.filter((m) => m.commit > left.commit) };
}

async function readTags(repo: string): Promise<History["tags"]> {
  let out = "";
  for await (const chunk of git(repo, ["for-each-ref", "refs/tags", "--format=%(refname:short)%09%(creatordate:unix)"])) out += chunk;
  return out.trim().split("\n").filter(Boolean).map((line) => { const [name, time] = line.split("\t"); return { name: name!, time: Number(time) }; });
}
