/** Throwaway repositories, built and read with the real git. */
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after } from "node:test";

const made: string[] = [];
after(() => made.forEach((dir) => rmSync(dir, { recursive: true, force: true })));

export function folder(): string {
  const dir = mkdtempSync(join(tmpdir(), "plotline-"));
  made.push(dir);
  return dir;
}

/** Every commit lands thirty days after the one before. */
export function repo(dir = folder()) {
  let day = 0;
  mkdirSync(dir, { recursive: true });
  const git = (...args: string[]) => {
    const date = new Date(Date.UTC(2020, 0, 1 + day)).toISOString();
    const identity = ["-c", "user.name=T", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false"];
    return execFileSync("git", ["-C", dir, ...identity, ...args], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
      env: {
        ...process.env,
        GIT_AUTHOR_DATE: date,
        GIT_COMMITTER_DATE: date,
        GIT_CONFIG_GLOBAL: "/dev/null",
      },
    });
  };
  const place = (path: string) => {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    return join(dir, path);
  };
  git("init", "-b", "main");
  return {
    dir,
    git,
    write: (path: string, lines: number, word = "line") =>
      writeFileSync(place(path), Array.from({ length: lines }, (_, i) => `${path} ${word} ${i}\n`).join("")),
    move: (from: string, to: string) => renameSync(join(dir, from), place(to)),
    remove: (path: string) => rmSync(join(dir, path)),
    commit: (message = "x") => {
      day += 30;
      git("add", "-A");
      git("commit", "--allow-empty", "-m", message);
    },
    merge: (branch: string) => {
      day += 30;
      git("merge", "--no-ff", branch, "-m", "merge");
    },
  };
}
