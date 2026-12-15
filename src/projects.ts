import { readdir } from "node:fs/promises";
import { join, basename } from "node:path";
import { promisify } from "node:util";
import { execFile } from "node:child_process";
import { readHistory } from "./history.ts";
import { buildFilm } from "./story.ts";
interface WorkflowRun {
  headSha: string;
  workflowName: string;
  conclusion: string;
  createdAt: string;
}

const exec = promisify(execFile);
async function isRepo(path: string) {
  const entries = await readdir(path);
  return entries.includes(".git") || ["HEAD", "objects", "refs"].every((f) => entries.includes(f));
}
export async function projects(root: string) {
  if (await isRepo(root)) return [root];
  const repos = [];
  for (const entry of await readdir(root, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name.startsWith(".") || entry.name === "node_modules") continue;
    const path = join(root, entry.name);
    if (await isRepo(path)) repos.push(path);
  }
  if (!repos.length) throw Error("No repositories found. Choose a Git repository or its parent folder.");
  return repos.sort();
}
export async function revision(repo: string, branch = "HEAD") {
  return (await exec("git", ["-C", repo, "rev-parse", "--verify", "--end-of-options", branch])).stdout.trim();
}
export async function makeFilm(
  repo: string,
  options: { branch?: string; exclude?: string[]; title?: string; github?: string },
) {
  const history = await readHistory(repo, options);
  const film = buildFilm(history, options.title ?? basename(repo).replace(/\.git$/, ""));
  const lives = history.files.filter((file) => file.sizes.length);
  film.files.forEach((file, i) => {
    const moves = lives[i]!.moves;
    if (moves.length) Object.assign(file, { moves });
  });
  if (options.github) {
    const slug = options.github;
    if (!/^[\w.-]+\/[\w.-]+$/.test(slug) || slug.startsWith("-"))
      throw Error("Use --github owner/repository");
    const read = async (args: string[]) =>
      JSON.parse((await exec("gh", [...args, "--repo", slug], { timeout: 15000 })).stdout);
    const [pulls, runs]: [unknown[], WorkflowRun[]] = await Promise.all([
      read([
        "pr",
        "list",
        "--state",
        "all",
        "--limit",
        "50",
        "--json",
        "number,state,createdAt,mergedAt,closedAt",
      ]),
      read(["run", "list", "--limit", "10", "--json", "workflowName,conclusion,createdAt,headSha"]),
    ]);
    const head = await revision(repo, options.branch);
    Object.assign(film, {
      github: {
        pulls,
        runs: runs
          .filter((r) => r.headSha === head)
          .map(({ workflowName, conclusion, createdAt }) => ({ workflowName, conclusion, createdAt })),
      },
    });
  }
  return film;
}
