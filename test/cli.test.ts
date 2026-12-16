import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { chmodSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { projects } from "../src/projects.ts";
import { folder, repo } from "./repo.ts";

const cli = fileURLToPath(new URL("../src/cli.ts", import.meta.url));
function fixture(root: string, name: string) {
  const r = repo(join(root, name));
  writeFileSync(join(r.dir, "a.txt"), "private fixture contents\n");
  writeFileSync(join(r.dir, "skip.txt"), "not for export");
  r.commit("private fixture message");
  return r.dir;
}

test("a clean CLI export includes two repositories and works as a standalone document", async () => {
  const root = folder();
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
    /skip\.txt|private fixture|t@example\.com|<script[^>]+src=|<link[^>]+href=|\bfetch\(|new EventSource|new WebSocket|\.innerHTML\s*=/i,
  );
  assert.doesNotMatch(html, /\{\{[A-Z]+\}\}/);
  assert.ok(html.slice(0, 1024).includes('<meta charset="utf-8"'));
  new Function(html.split("<script>")[1]!.split("</script>")[0]!);
  assert.match(html, /default-src 'none'/);
  assert.equal(html.match(/data:font\/woff2;base64/g)?.length, 2);
});

test("CLI reports excluded histories and prevents accidental sharing of a parent folder", () => {
  const root = folder();
  const dir = fixture(root, "one");
  function fail(...args: string[]) {
    return () => execFileSync(process.execPath, [cli, ...args], { cwd: root, stdio: "pipe" });
  }
  assert.throws(fail(dir, "--exclude", "**"), /No files are left/);
  assert.throws(fail(root, "--team"), /Choose one project/);
  fixture(root, "two");
  assert.throws(fail(root, "--team"), /Choose one project/);
  assert.throws(fail(dir, "--branch", "missing"), /missing/);
  assert.throws(fail("nowhere"), /There is no folder at nowhere/);
  assert.throws(fail(dir, "--no-write"), /requires --team or --live/);
});

test("a folder that cannot be read does not hide the projects next to it", async () => {
  const root = folder();
  const dir = fixture(root, "open");
  const locked = fixture(root, "locked");
  chmodSync(locked, 0);
  try {
    assert.deepEqual(await projects(root), [dir]);
  } finally {
    chmodSync(locked, 0o700);
  }
});
