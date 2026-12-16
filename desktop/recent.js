/** Remembers the last projects opened, newest first. */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname } from "node:path";

const LIMIT = 6;
export const nameOf = (path) => basename(path).replace(/\.git$/, "");
const placeOf = (path) => dirname(path).replace(homedir(), "~");

export function recentProjects(file) {
  let paths = [];
  try {
    const saved = JSON.parse(readFileSync(file, "utf8"));
    if (Array.isArray(saved)) paths = saved.filter((path) => typeof path === "string");
  } catch {
    // First run, or a damaged list: start again.
  }
  return {
    list: () =>
      paths
        .filter((path) => existsSync(path))
        .map((path) => ({ path, name: nameOf(path), place: placeOf(path) })),
    add(path) {
      paths = [path, ...paths.filter((other) => other !== path)].slice(0, LIMIT);
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, JSON.stringify(paths));
    },
  };
}
