/** Finds git projects on disk and makes a film of each one. */
import { execFile } from "node:child_process";
import { readdir } from "node:fs/promises";
import { basename, join } from "node:path";
import { promisify } from "node:util";
import { readGitHub, type GitHubSnapshot } from "./github.ts";
import { readHistory } from "./history.ts";
import { buildFilm, type Film } from "./story.ts";

const exec = promisify(execFile);

export type FilmOptions = { branch?: string; exclude?: string[]; title?: string; github?: string };
export type ProjectFilm = Film & { github?: GitHubSnapshot };

async function isRepo(path: string): Promise<boolean> {
  const entries = await readdir(path);
  const bare = ["HEAD", "objects", "refs"];
  return entries.includes(".git") || bare.every((name) => entries.includes(name));
}

/** The given repository, or the ones right inside the given folder. */
export async function projects(root: string): Promise<string[]> {
  if (await isRepo(root)) return [root];
  const repos: string[] = [];
  for (const entry of await readdir(root, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name.startsWith(".") || entry.name === "node_modules") continue;
    const path = join(root, entry.name);
    if (await isRepo(path).catch(() => false)) repos.push(path);
  }
  if (!repos.length) throw new Error("No repositories found. Choose a Git repository or its parent folder.");
  return repos.sort();
}

export async function revision(repo: string, branch = "HEAD"): Promise<string> {
  const args = ["-C", repo, "rev-parse", "--verify", "--end-of-options", branch];
  return (await exec("git", args)).stdout.trim();
}

export async function makeFilm(repo: string, options: FilmOptions): Promise<ProjectFilm> {
  const title = options.title ?? basename(repo).replace(/\.git$/, "");
  const film = buildFilm(await readHistory(repo, options), title);
  if (!options.github) return film;
  return { ...film, github: await readGitHub(options.github, await revision(repo, options.branch)) };
}

/** One film per project. With several, those that cannot be read are reported and left out. */
export async function makeFilms(
  repos: string[],
  options: FilmOptions,
  skipped: (repo: string, error: unknown) => void = () => {},
): Promise<ProjectFilm[]> {
  const films: ProjectFilm[] = [];
  for (const repo of repos) {
    try {
      films.push(await makeFilm(repo, options));
    } catch (error) {
      if (repos.length === 1) throw error;
      skipped(repo, error);
    }
  }
  if (!films.length) throw new Error("No readable project history.");
  return films;
}
