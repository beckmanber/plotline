import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync, rmSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { projects } from "../src/projects.ts";

const cli = fileURLToPath(new URL("../src/cli.ts", import.meta.url));
function fixture(root: string, name: string) {
  const dir = join(root, name);
  mkdirSync(dir);
  const git = (...args: string[]) =>
    execFileSync(
      "git",
      [
        "-C",
        dir,
        "-c",
        "user.name=Test",
        "-c",
        "user.email=test@example.org",
        "-c",
        "commit.gpgsign=false",
        ...args,
      ],
      { stdio: "pipe" },
    );
  git("init", "-b", "main");
  writeFileSync(join(dir, "a.txt"), "private fixture contents\n");
  writeFileSync(join(dir, "skip.txt"), "not for export");
  git("add", ".");
  git("commit", "-m", "private fixture message");
  return dir;
}
test("a clean CLI export includes two repositories and works as a standalone document", async (t) => {
  const root = mkdtempSync(join(tmpdir(), "plotline-cli-"));
  t.after(() => rmSync(root, { force: true, recursive: true }));
  const a = fixture(root, "project one"),
    b = fixture(root, "projeto ação");
  fixture(root, ".hidden");
  fixture(root, "node_modules");
  assert.deepEqual(await projects(root), [a, b]);
  const out = join(root, "my galaxy.html");
  execFileSync(process.execPath, [cli, root, "--out", out, "--exclude", "skip.txt"]);
  const html = readFileSync(out, "utf8");
  const galaxy = JSON.parse(html.split('id="film">')[1]!.split("</script>")[0]!);
  assert.deepEqual(
    galaxy.systems.map((s: any) => s.title),
    ["project one", "projeto ação"],
  );
  assert.deepEqual(
    galaxy.systems.map((s: any) => s.files[0].path),
    ["a.txt", "a.txt"],
  );
  assert.doesNotMatch(
    html,
    /skip\.txt|private fixture|test@example\.org|<script[^>]+src=|<link[^>]+href=|\bfetch\(|new EventSource|new WebSocket|\.innerHTML\s*=/i,
  );
  assert.doesNotMatch(html, /\{\{[A-Z]+\}\}/);
  assert.ok(html.slice(0, 1024).includes('<meta charset="utf-8"'));
  new Function(html.split("<script>")[1]!.split("</script>")[0]!);
  assert.match(html, /default-src 'none'/);
  assert.equal(html.match(/data:font\/woff2;base64/g)?.length, 2);
});
test("CLI reports excluded histories and prevents accidental sharing of a parent folder", (t) => {
  const root = mkdtempSync(join(tmpdir(), "plotline-errors-"));
  t.after(() => rmSync(root, { force: true, recursive: true }));
  const dir = fixture(root, "one");
  function fail(...args: string[]) {
    return () => execFileSync(process.execPath, [cli, ...args], { cwd: root, stdio: "pipe" });
  }
  assert.throws(fail(dir, "--exclude", "**"), /No files are left/);
  assert.throws(fail(root, "--team"), /Choose one project/);
  fixture(root, "two");
  assert.throws(fail(root, "--team"), /Choose one project/);
  assert.throws(fail(dir, "--branch", "missing"), /missing/);
  assert.throws(fail(dir, "--no-write"), /requires --team or --live/);
});
