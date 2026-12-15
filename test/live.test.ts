import test from "node:test";
import assert from "node:assert/strict";
import { Readable } from "node:stream";
import { relay } from "../src/live.ts";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
import { createRequire } from "node:module";

test("two editors report only mapped folders, stop and expire", async (t) => {
  const { server, viewer, invite, update } = relay("<body></body>", ["src", "tests"], 500);
  t.after(() => server.emit("close"));
  const messages: any[] = [],
    revisions: string[] = [];
  // Exercise the actual HTTP request handler without requiring an open port.
  const addressPort = 43210,
    base = "http://127.0.0.1:" + addressPort;
  const fetch = async (url: string, options: any = {}) => {
    const request = Object.assign(Readable.from([options.body ?? ""]), {
      headers: { host: "127.0.0.1:" + addressPort, authorization: options.headers?.Authorization },
      method: options.method ?? "GET",
      url: url.slice(base.length),
    });
    return new Promise<any>((resolve) => {
      let status = 0;
      const result = (body: string) =>
        resolve({
          status,
          ok: status >= 200 && status < 300,
          text: () => body,
          json: () => JSON.parse(body),
        });
      server.emit("request", request, {
        setHeader() {},
        on() {},
        writeHead(n: number) {
          status = n;
        },
        end: result,
        write(data: string) {
          if (data.startsWith("event: revision")) revisions.push(data);
          if (data.startsWith("data: ")) messages.push(JSON.parse(data.slice(6)));
          result("");
        },
      });
    });
  };
  assert.equal((await fetch(base + "/groups")).status, 404);
  const headers = { Authorization: "Bearer " + invite };
  assert.equal((await fetch(base + "/groups", { headers: { Authorization: "Bearer wrong" } })).status, 404);
  assert.equal((await fetch(base + "/edit", { method: "POST", headers, body: "invalid" })).status, 400);
  assert.equal(
    (await fetch(base + "/edit", { method: "POST", headers, body: "x".repeat(1025) })).status,
    413,
  );
  const unknown = { id: "f".repeat(32), name: "Editor", group: "missing" };
  assert.equal(
    (await fetch(base + "/edit", { method: "POST", headers, body: JSON.stringify(unknown) })).status,
    400,
  );
  const wrapper = (await fetch(base + viewer)).text();
  assert.ok(!wrapper.includes(invite));
  assert.match(wrapper, /connect-src 'self'/);
  const live = (await fetch(base + viewer + "film")).text();
  assert.match(live, /crewUpdate/);
  assert.ok(!live.includes(invite));
  await fetch(base + viewer + "events");
  const next = () => messages.shift();
  assert.deepEqual(next(), []);
  const src = await readFile(new URL("../editor/extension.js", import.meta.url), "utf8");
  async function editor(name: string, group: string) {
    const folder = { uri: { scheme: "file" } },
      document = { uri: { scheme: "file" } },
      api: any = {},
      commands: any = {};
    const vscode = {
      StatusBarAlignment: { Left: 1 },
      commands: { registerCommand: (id: string, f: any) => (commands[id] = f) },
      workspace: {
        workspaceFolders: [folder],
        isTrusted: true,
        getWorkspaceFolder: () => folder,
        asRelativePath: () => group + "/private/file.ts",
        onDidChangeTextDocument: (f: any) => (commands.edit = f),
      },
      window: {
        activeTextEditor: { document },
        showInputBox: ({ password }: any) => (password ? addressPort + ":" + invite : name),
        createStatusBarItem: () => ({ show() {}, dispose() {} }),
      },
    };

    vm.runInNewContext(src, {
      setTimeout,
      clearTimeout,
      exports: api,
      require: (id: string) => (id === "vscode" ? vscode : createRequire(import.meta.url)(id)),
      fetch,
      AbortSignal,
    });
    api.activate({ subscriptions: [] });
    await commands["plotline.join"]();
    await commands.edit({ document, contentChanges: [{ text: "secret" }] });
    return api;
  }
  const a = await editor("A", "src");
  assert.deepEqual(await next(), [{ name: "A", group: "src" }]);
  await editor("B", "tests");
  assert.deepEqual(await next(), [
    { name: "A", group: "src" },
    { name: "B", group: "tests" },
  ]);
  await a.deactivate();
  assert.deepEqual(await next(), [{ name: "B", group: "tests" }]);
  await new Promise((resolve) => setTimeout(resolve, 1100));
  assert.deepEqual(next(), []);
  update("<body>revision two</body>", ["new"]);
  assert.equal(revisions.length, 2);
  assert.notEqual(revisions[0], revisions[1]);
  assert.deepEqual((await fetch(base + "/groups", { headers })).json(), ["new"]);
  assert.match((await fetch(base + viewer + "film")).text(), /revision two/);
});

test("room restart reuses both links, rotation invalidates them without changing the port", async (t) => {
  const { roomFor } = await import("../src/session.ts");
  const { mkdtemp, rm } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const dir = await mkdtemp(join(tmpdir(), "plotline-room-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const first = await roomFor("alpha", false, dir);
  await first.save(40001);
  const again = await roomFor("alpha", false, dir);
  assert.deepEqual(again.room, { ...first.room, port: 40001 });
  const rotated = await roomFor("alpha", true, dir);
  assert.equal(rotated.room.port, 40001);
  assert.notEqual(rotated.room.invite, first.room.invite);
  assert.notEqual(rotated.room.viewer, first.room.viewer);
  await rotated.save(40001);
  assert.deepEqual((await roomFor("alpha", false, dir)).room, rotated.room);
  assert.notEqual((await roomFor("beta", false, dir)).room.invite, rotated.room.invite);
});

test("an opted-in editor remembers its private room, reconnects, then forgets", async () => {
  const source = await readFile(new URL("../editor/extension.js", import.meta.url), "utf8");
  const secrets = new Map(),
    callbacks: any[] = [],
    events: any[] = [];
  const folder = { uri: { scheme: "file" } },
    document = { uri: { scheme: "file" } };
  let online = true,
    questions = 0;
  function boot() {
    const api: any = {},
      commands: any = {};
    const vscode = {
      StatusBarAlignment: { Left: 1 },
      commands: { registerCommand: (id: string, f: any) => (commands[id] = f) },
      workspace: {
        workspaceFolders: [folder],
        isTrusted: true,
        getWorkspaceFolder: () => folder,
        asRelativePath: () => "src/demo.ts",
        onDidChangeTextDocument: (f: any) => (commands.edit = f),
      },
      window: {
        activeTextEditor: { document },
        showQuickPick: (a: any) => a[1],
        showInputBox: ({ password }: any) => {
          questions++;
          return password ? "http://192.168.0.3:41111/" + "a".repeat(48) + "/#" + "b".repeat(48) : "Tester";
        },
        createStatusBarItem: () => ({ show() {}, dispose() {} }),
      },
    };
    const fetch = async (url: string, options: any) => {
      if (!online) throw Error("offline");
      if (options.body) events.push(JSON.parse(options.body));
      return { ok: true, json: () => ["src"] };
    };
    vm.runInNewContext(source, {
      setTimeout: (fn: any) => callbacks.push(fn),
      clearTimeout: () => {},
      exports: api,
      require: (id: string) => (id === "vscode" ? vscode : createRequire(import.meta.url)(id)),
      fetch,
      AbortSignal,
    });
    api.activate({
      subscriptions: [],
      secrets: {
        get: (k: string) => secrets.get(k),
        store: (k: string, v: string) => secrets.set(k, v),
        delete: (k: string) => secrets.delete(k),
      },
    });
    return { commands, api };
  }
  const first = boot();
  await first.commands["plotline.join"]();
  await first.api.deactivate();
  assert.equal(secrets.size, 1);
  callbacks.length = 0;
  online = false;
  const second = boot();
  await callbacks.shift()();
  online = true;
  await callbacks.shift()();
  await second.commands.edit({ document, contentChanges: [{ text: "private" }] });
  assert.equal(events.at(-1).group, "src");
  assert.equal(questions, 2);
  await second.commands["plotline.stop"]();
  assert.equal(secrets.size, 0);
});
