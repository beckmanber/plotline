import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { parseLog, readHistory } from "../src/history.ts";
import { renderPage } from "../src/page.ts";
import { makeFilm } from "../src/projects.ts";
import { buildFilm, groupFiles } from "../src/story.ts";

// These tests build real repositories and read them with the real git.
const made: string[] = [];
after(() => made.forEach((d) => rmSync(d, { recursive: true, force: true })));
let day = 0;
function repo() {
  const dir = mkdtempSync(join(tmpdir(), "plotline-"));
  made.push(dir);
  const git = (...args: string[]) => {
    const date = new Date(Date.UTC(2020, 0, 1 + day)).toISOString();
    return execFileSync(
      "git",
      [
        "-C",
        dir,
        "-c",
        "user.name=T",
        "-c",
        "user.email=t@example.com",
        "-c",
        "commit.gpgsign=false",
        ...args,
      ],
      {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
        env: {
          ...process.env,
          GIT_AUTHOR_DATE: date,
          GIT_COMMITTER_DATE: date,
          GIT_CONFIG_GLOBAL: "/dev/null",
        },
      },
    );
  };
  git("init", "-b", "main");
  const write = (path: string, lines: number, word = "line") => {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(
      join(dir, path),
      Array.from({ length: lines }, (_, i) => `${path} ${word} ${i}\n`).join(""),
    );
  };
  const commit = (message = "x") => {
    day += 30;
    git("add", "-A");
    git("commit", "--allow-empty", "-m", message);
  };
  return {
    dir,
    git,
    write,
    commit,
    move: (a: string, b: string) => {
      mkdirSync(dirname(join(dir, b)), { recursive: true });
      renameSync(join(dir, a), join(dir, b));
    },
    remove: (a: string) => rmSync(join(dir, a)),
  };
}
const sizes = async (dir: string) =>
  Object.fromEntries((await readHistory(dir)).files.map((f) => [f.path, f.sizes.map((s) => s[1])]));

test("follows a file through edits, renames, deletion and return", async () => {
  const r = repo();
  r.write("a.txt", 10);
  r.write("gone.txt", 4);
  r.write("empty.txt", 0);
  r.commit();
  r.write("a.txt", 12);
  r.commit();
  r.move("a.txt", "lib/b.txt");
  r.remove("gone.txt");
  r.commit();
  r.write("gone.txt", 6);
  r.commit();
  assert.deepEqual(await sizes(r.dir), {
    "lib/b.txt": [10, 12, 12],
    "gone.txt": [4, -1, 6],
    "empty.txt": [0],
  });
});

test("two files can swap names in one commit", async () => {
  const r = repo();
  r.write("one.txt", 30);
  r.write("two.txt", 50, "other");
  r.commit();
  r.move("one.txt", "t");
  r.move("two.txt", "one.txt");
  r.move("t", "two.txt");
  r.commit();
  const h = await readHistory(r.dir);
  assert.deepEqual(Object.fromEntries(h.files.map((f) => [f.path, f.sizes.at(-1)![1]])), {
    "one.txt": 50,
    "two.txt": 30,
  });
});

test("a merged branch counts once, when it lands", async () => {
  const r = repo();
  r.write("a.txt", 5);
  r.commit();
  r.git("checkout", "-b", "side");
  r.write("b.txt", 7);
  r.commit();
  r.write("b.txt", 9);
  r.commit();
  r.git("checkout", "main");
  r.write("a.txt", 6);
  r.commit();
  day += 30;
  r.git("merge", "--no-ff", "side", "-m", "merge");
  const h = await readHistory(r.dir);
  assert.equal(h.commits.length, 3);
  assert.deepEqual(await sizes(r.dir), { "a.txt": [5, 6], "b.txt": [9] });
});

test("odd file names survive, and hostile ones cannot inject markup", async () => {
  const r = repo();
  const odd = ["with\ttab.txt", "new\nline.txt", "ação ☃.txt", "<script>alert(1)<!--.txt"];
  odd.forEach((name, i) => r.write(name, i + 1));
  r.commit();
  const h = await readHistory(r.dir);
  assert.deepEqual(h.files.map((f) => f.path).sort(), [...odd].sort());
  assert.ok(!(await renderPage(buildFilm(h, "</script><img>"))).match(/<script>alert|<\/script><img/));
});

test("locked and excluded files are left out", async () => {
  const r = repo();
  r.write("package-lock.json", 900);
  r.write("web/yarn.lock", 900);
  r.write("docs/api/x.md", 3);
  r.write("src/a.ts", 3);
  r.commit();
  assert.deepEqual(
    (await readHistory(r.dir, { exclude: ["docs/api/**"] })).files.map((f) => f.path),
    ["src/a.ts"],
  );
});

test("the log can be cut at any byte", async () => {
  const log =
    "\x01aaa 100\n\n3\t0\tx.txt\0" + "1\t1\t\0old.txt\0new.txt\0" + "\x01bbb 200\n\n-\t-\tpic.png\0";
  for (let size = 1; size < 12; size++) {
    const commits = [];
    for await (const c of parseLog(
      (async function* () {
        for (let i = 0; i < log.length; i += size) yield log.slice(i, i + size);
      })(),
    ))
      commits.push(c);
    assert.deepEqual(
      commits.map((c) => [c.hash, c.time, c.files.map((f) => f.path)]),
      [
        ["aaa", 100, ["x.txt", "new.txt"]],
        ["bbb", 200, ["pic.png"]],
      ],
    );
    assert.equal(commits[0]!.files[1]!.from, "old.txt");
  }
});

test("the film tells the moves, the arrivals and the deletions", async () => {
  const r = repo();
  for (let i = 0; i < 4; i++) r.write(`app/f${i}.py`, 50);
  r.write("old/legacy.py", 60);
  r.commit();
  for (let i = 0; i < 4; i++) r.move(`app/f${i}.py`, `src/f${i}.py`);
  r.commit();
  r.write("tests/t.py", 80);
  r.commit();
  r.remove("old/legacy.py");
  r.commit();
  r.git("tag", "v1.0.0");
  r.write("src/f0.py", 55);
  r.commit();
  const film = buildFilm(await readHistory(r.dir), "demo");
  assert.deepEqual(
    film.chapters.map((c) => c.text),
    [
      "It starts with 5 files.",
      "4 files move from app to src.",
      "tests appears, with 1 file.",
      "old is gone: its last file left.",
      "5 files today. 4 of the first 5 are still here.",
    ],
  );
});

test("a folder is gone only when it was really empty that day", async () => {
  const r = repo();
  r.write("app/a.py", 90);
  r.write("app/b.py", 80);
  r.write("app/old.py", 70);
  r.commit();
  r.remove("app/old.py");
  r.commit();
  r.move("app/a.py", "src/a.py");
  r.move("app/b.py", "src/b.py");
  r.commit();
  r.write("src/a.py", 95);
  r.commit();
  const told = buildFilm(await readHistory(r.dir), "demo").chapters.map((c) => c.text);
  assert.deepEqual(told.slice(1, 3), [
    "app drops 70 lines, 29% of what it had.",
    "2 files move from app to src.",
  ]);
});

test("a dominant folder is opened, and folders are never more than eight", () => {
  const file = (path: string, n: number) => ({ path, sizes: [[0, n]] as [number, number][], moves: [] });
  assert.deepEqual(
    groupFiles([
      file("src/core/a", 500),
      file("src/ui/b", 300),
      file("src/c", 20),
      file("docs/d", 50),
    ]).groups.map((g) => g.path),
    ["src/core", "src/ui", "docs", "src"],
  );
  const many = groupFiles(Array.from({ length: 20 }, (_, i) => file(`d${i}/x`, 10 + i)));
  assert.equal(many.groups.length, 8);
  assert.equal(many.groups.at(-1)!.name, "other folders");
});

test("problems are explained", async () => {
  const empty = repo();
  await assert.rejects(readHistory(empty.dir));
  await assert.rejects(readHistory(tmpdir()), /not a git repository/);
  await assert.rejects(readHistory(empty.dir, { branch: "--output=x" }), /cannot start with a dash/);
});

test("an excluded folder leaves no trace, even in files that moved out of it", async () => {
  const r = repo();
  r.write("secret/plan.txt", 40);
  r.write("secret/notes.txt", 40);
  r.write("readme.txt", 5);
  r.commit();
  r.move("secret/plan.txt", "src/plan.txt");
  r.move("secret/notes.txt", "src/notes.txt");
  r.commit();
  r.move("src/plan.txt", "lib/plan.txt");
  r.commit();
  const film = await makeFilm(r.dir, { exclude: ["secret/**"], title: "t" });
  assert.ok(!JSON.stringify(film).includes("secret"));
  const plan = film.files.find((f) => f.path === "lib/plan.txt")!;
  assert.deepEqual(plan.sizes, [
    [1, 40],
    [2, 40],
  ]);
  assert.deepEqual((plan as typeof plan & { moves: unknown }).moves, [
    { commit: 2, from: "src/plan.txt", to: "lib/plan.txt" },
  ]);
});
