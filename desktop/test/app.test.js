import assert from "node:assert/strict";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, test } from "node:test";
import { fileURLToPath } from "node:url";
import { _electron } from "playwright-core";
import { folder, repo } from "../../test/repo.ts";

// PLOTLINE_APP points at a packaged app. Without it, the tests run the source.
const packaged = process.env.PLOTLINE_APP;
const source = fileURLToPath(new URL("..", import.meta.url));
let app;

async function launch(profile = folder(), env = {}) {
  app = await _electron.launch({
    ...(packaged ? { executablePath: packaged } : {}),
    args: [...(packaged ? [] : [source]), `--user-data-dir=${profile}`],
    env: { ...process.env, ...env },
  });
  const start = await app.firstWindow();
  await start.waitForSelector("#prompt:not(:empty)");
  return start;
}
afterEach(async () => {
  await app?.close();
  app = undefined;
});

const open = (start, path) => start.evaluate((path) => plotline.open(path), path);
const menu = (label) =>
  app.evaluate(({ Menu }, label) => {
    const find = (items) => {
      for (const item of items) {
        const found = item.label === label ? item : item.submenu && find(item.submenu.items);
        if (found) return found;
      }
    };
    find(Menu.getApplicationMenu().items).click();
  }, label);

async function until(check, message, limit = 20_000) {
  const end = Date.now() + limit;
  while (Date.now() < end) {
    const value = await Promise.resolve(check()).catch(() => undefined);
    if (value) return value;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  assert.fail(message);
}
const filmPage = () => app.windows().find((page) => page.url().startsWith("plotline://"));
/** The film, once it is playing. */
const film = () =>
  until(async () => {
    const page = filmPage();
    return (await page?.evaluate("clock > 0")) && page;
  }, "the film did not start");
const problem = (start) => until(() => start.locator("#problem").textContent(), "no explanation appeared");

function project(name = "my project") {
  const r = repo(join(folder(), name));
  r.write("src/a.ts", 40);
  r.write("docs/b.md", 10);
  r.commit();
  r.write("src/c.ts", 20);
  r.commit();
  return r;
}

test("opens a project, plays its film and goes back", async () => {
  const start = await launch();
  assert.equal(await start.locator("#recent").isHidden(), true);
  await open(start, project().dir);
  const page = await film();
  assert.equal(await page.evaluate("film.title"), "my project");
  assert.equal(await page.evaluate("film.files.length"), 3);
  assert.equal(await start.locator("#title").textContent(), "my project");
  await start.click("#back");
  await until(() => !filmPage(), "the film stayed open");
  assert.equal(await start.locator("#recent button span").textContent(), "my project");
  await start.click("#recent button");
  await film();
});

test("remembers projects between runs and forgets the ones that are gone", async () => {
  const profile = folder();
  const kept = project("kept"),
    gone = project("gone");
  let start = await launch(profile);
  for (const { dir } of [gone, kept]) {
    await open(start, dir);
    await until(async () => (await film()).evaluate((dir) => dir.endsWith(film.title), dir), "wrong film");
  }
  await app.close();
  rmSync(gone.dir, { recursive: true });
  start = await launch(profile);
  assert.deepEqual(await start.locator("#recent button span").allTextContents(), ["kept"]);
  await app.close();
  writeFileSync(join(profile, "projects.json"), "{broken");
  start = await launch(profile);
  assert.equal(await start.locator("#recent").isHidden(), true);
});

test("a folder of projects opens as galaxies, and entering one keeps working", async () => {
  const root = folder();
  for (const name of ["one", "two"]) {
    const r = repo(join(root, name));
    r.write("a.txt", 3);
    r.commit();
  }
  const start = await launch();
  await open(start, root);
  const page = await until(async () => {
    const page = filmPage();
    return (await page?.evaluate("overview")) && page;
  }, "no galaxy");
  await page.evaluate(`location.hash = "system-1"; location.reload()`);
  await until(() => page.evaluate(`!overview && film.title === "two"`), "the galaxy did not open");
  await start.click("#live");
  assert.equal(await start.locator("#live").getAttribute("aria-pressed"), "true");
});

test("live shows new commits, but not while a panel is open", async () => {
  const start = await launch();
  const r = project();
  await open(start, r.dir);
  const page = await film();
  await start.click("#live");
  await until(() => page.evaluate("ambient"), "live did not jump to the latest commit");
  r.write("src/new.ts", 30);
  r.commit();
  await until(() => page.evaluate("film.files.length === 4 && ambient"), "the commit did not appear");

  await page.evaluate(`$("files").click()`);
  r.write("src/later.ts", 30);
  r.commit();
  await new Promise((resolve) => setTimeout(resolve, 7000));
  assert.equal(await page.evaluate("panel.open && film.files.length"), 4);
  await page.evaluate(`$("close").click()`);
  await until(() => page.evaluate("film.files.length === 5"), "the waiting commit did not appear");

  await start.click("#live");
  r.write("src/off.ts", 30);
  r.commit();
  await new Promise((resolve) => setTimeout(resolve, 7000));
  assert.equal(await page.evaluate("film.files.length"), 5);
});

test("explains what is wrong and lets you try again", async () => {
  const start = await launch();
  const empty = folder();
  await open(start, empty);
  assert.match(await problem(start), /no git project in this folder/);
  await open(start, join(empty, "missing"));
  await until(async () => /nothing at/.test(await problem(start)), "missing folder");
  writeFileSync(join(empty, "file.txt"), "");
  await open(start, join(empty, "file.txt"));
  await until(async () => /That is a file/.test(await problem(start)), "file");
  await open(start, repo().dir);
  await until(async () => /no commits/i.test(await problem(start)), "empty repository");
  await open(start, project().dir);
  await film();
  assert.equal(await start.locator("#problem").textContent(), "");
});

test("only the last project asked for is shown", async () => {
  const start = await launch();
  const dirs = ["first", "second", "third"].map((name) => project(name).dir);
  await start.evaluate((dirs) => dirs.forEach((dir) => plotline.open(dir)), dirs);
  await until(async () => (await film()).evaluate(`film.title === "third"`), "wrong film");
  await new Promise((resolve) => setTimeout(resolve, 1000));
  assert.equal(app.windows().filter((page) => page.url().startsWith("plotline://")).length, 1);
  await start.evaluate((dir) => plotline.open(dir), dirs[0]);
  await start.evaluate(() => plotline.back());
  await new Promise((resolve) => setTimeout(resolve, 1500));
  assert.equal(filmPage(), undefined);
});

test("saves the image, the web page and a full video even when hidden", async () => {
  const start = await launch();
  const out = folder();
  await open(start, project().dir);
  const page = await film();
  await app.evaluate(({ session, dialog }, out) => {
    session.defaultSession.on("will-download", (_, item) => {
      item.setSavePath(`${out}/${item.getFilename()}`);
      item.once("done", (_, state) => (globalThis.saved = state));
    });
    dialog.showSaveDialog = async (_, { defaultPath }) => ({
      filePath: `${out}/${defaultPath.split("/").at(-1)}`,
    });
  }, out);
  const saved = async (name) => {
    await until(() => app.evaluate(() => globalThis.saved === "completed"), `${name} was not saved`, 60_000);
    await app.evaluate(() => (globalThis.saved = ""));
    return readFileSync(join(out, name));
  };

  await page.evaluate(`$("image").click()`);
  const image = await saved("my project-plotline.png");
  assert.deepEqual([image.readUInt32BE(16), image.readUInt32BE(20)], [3840, 2160]);

  await menu("Save as Web Page…");
  const html = join(out, "my project-plotline.html");
  await until(() => existsSync(html) && readFileSync(html, "utf8").endsWith("</html>\n"), "no web page");

  const length = await page.evaluate("LENGTH");
  await page.evaluate(`$("video").click()`);
  await app.evaluate(({ BrowserWindow }) => {
    const [window] = BrowserWindow.getAllWindows();
    window.emit("blur");
    setTimeout(() => window.hide(), 500);
  });
  const video = await saved("my project-plotline.mp4");
  assert.equal(video.toString("latin1", 4, 8), "ftyp");
  if (process.env.KEEP) writeFileSync(process.env.KEEP, video);
  assert.ok(length > 1 && video.length > 100_000);
});

test("pages cannot leave the app or reach the system", async () => {
  const start = await launch();
  await open(start, project("<img src=x onerror=alert(1)>").dir);
  const page = await film();
  assert.equal(await start.locator("#title img, #recent img").count(), 0);
  assert.deepEqual(await page.evaluate("[typeof require, typeof process, typeof plotline]"), [
    "undefined",
    "undefined",
    "undefined",
  ]);
  for (const target of [start, page]) {
    const url = target.url();
    assert.equal(await target.evaluate(`window.open("https://example.com")`), null);
    await target.evaluate(`void (location.href = "https://example.com")`);
    await new Promise((resolve) => setTimeout(resolve, 500));
    assert.equal(target.url(), url);
  }
  assert.equal(
    await page.evaluate(`fetch("https://example.com").then(() => "open", () => "blocked")`),
    "blocked",
  );
});

test("full screen hides the title bar and the menu follows the film", async () => {
  const start = await launch();
  const enabled = () =>
    app.evaluate(({ Menu }) =>
      Menu.getApplicationMenu()
        .items.flatMap((item) => item.submenu.items)
        .filter((item) => ["Live", "Back to Projects", "Save as Web Page…"].includes(item.label))
        .map((item) => item.enabled),
    );
  assert.deepEqual(await enabled(), [false, false, false]);
  await open(start, project().dir);
  await film();
  assert.deepEqual(await enabled(), [true, true, true]);
  const gap = () =>
    app.evaluate(({ BrowserWindow }) => {
      const [window] = BrowserWindow.getAllWindows();
      const film = window.contentView.children.at(-1).getBounds();
      return [film.y, window.getContentBounds().height - film.height - film.y];
    });
  assert.deepEqual(await gap(), [44, 0]);
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(700, 500));
  await until(async () => (await gap()).join() === "44,0", "the film did not follow the window");
  await menu("Back to Projects");
  await until(() => !filmPage(), "the menu did not go back");
});

test("says how to get git when it is missing", { skip: !!packaged }, async () => {
  const start = await launch();
  await app.evaluate(() => (process.env.PATH = "/nowhere"));
  await open(start, project().dir);
  assert.match(await problem(start), /needs git/);
});
