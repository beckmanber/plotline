const vscode = require("vscode");
const { randomBytes, createHash } = require("node:crypto");
const { spawn } = require("node:child_process");
const { join } = require("node:path");
const { window, workspace, commands } = vscode;

let context;
// Hosting: the CLI process and the link it printed.
let hosting, inviteLink;
// Sharing: the room this window reports to, and the timers that bring it back.
let session, reconnect, retry;

function key(folder) {
  return "plotline." + createHash("sha256").update(folder.uri.toString()).digest("hex");
}

function parseInvite(input) {
  if (/^\d{1,5}:[a-f0-9]{48}$/.test(input)) {
    const [port, token] = input.split(":");
    return { url: "http://127.0.0.1:" + port, token };
  }
  const match =
    /^(http:\/\/(?:127\.0\.0\.1|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(?:1[6-9]|2\d|3[01])\.\d+\.\d+|100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.\d+\.\d+):\d{1,5})\/[a-f0-9]{48}\/#([a-f0-9]{48})$/.exec(
      input,
    );
  if (match) return { url: match[1], token: match[2] };
}

async function chooseFolder() {
  const folders = workspace.workspaceFolders;
  if (!workspace.isTrusted || !folders?.length) {
    window.showErrorMessage("Open a trusted repository first.");
    return;
  }
  return folders.length === 1 ? folders[0] : window.showWorkspaceFolderPick();
}

async function host(rotate = false) {
  if (hosting) return window.showInformationMessage("Already hosting. Stop hosting first to change rooms.");
  const folder = await chooseFolder();
  if (!folder || folder.uri.scheme !== "file") return;
  const choice = await window.showWarningMessage(
    (rotate ? "Invalidate old links and host " : "Host ") +
      folder.name +
      " on a trusted private network? Anyone with the link can view file names, dates and aliases. Traffic uses HTTP.",
    "Host room",
  );
  if (!choice || hosting) return;
  const cli = join(context.extensionPath, "dist", "cli.js");
  const child = (hosting = spawn(
    "node",
    [cli, folder.uri.fsPath, "--team", "--no-write", ...(rotate ? ["--rotate"] : [])],
    { stdio: ["ignore", "pipe", "pipe"] },
  ));
  const indicator = window.createStatusBarItem(vscode.StatusBarAlignment.Left, 51);
  indicator.text = "Plotline · Starting";
  indicator.command = "plotline.end";
  indicator.tooltip = "Stop hosting";
  indicator.show();
  let log = "",
    problem = "";
  child.stderr.on("data", (data) => {
    problem = (problem + data).slice(-500);
  });
  child.stdout.on("data", (data) => {
    if (hosting !== child || inviteLink) return;
    log += data;
    const link = log.match(/Invite: (http:\/\/[^\s]+)\n/)?.[1];
    if (!link || !parseInvite(link)) return;
    inviteLink = link;
    indicator.text = "Plotline · Hosting";
    vscode.env.openExternal(vscode.Uri.parse(link));
    window
      .showInformationMessage(
        "Room ready. Share the private link with your team.",
        "Copy invite",
        "Join as editor",
      )
      .then((action) => {
        if (hosting !== child) return;
        if (action === "Copy invite") copyInvite();
        if (action === "Join as editor") joinRoom(link, folder);
      });
  });
  function finish(message) {
    indicator.dispose();
    if (hosting !== child) return;
    hosting = inviteLink = undefined;
    if (message) window.showErrorMessage(message);
  }
  child.once("error", () => finish("Could not start Plotline. Install Node.js 22.18+ on PATH."));
  child.once("close", (code) => finish(code ? problem || "Plotline stopped." : ""));
}

function copyInvite() {
  if (!inviteLink) return window.showInformationMessage("Host a room first.");
  return vscode.env.clipboard.writeText(inviteLink);
}

function end() {
  hosting?.kill();
}

async function getGroups(s) {
  const res = await fetch(s.url + "/groups", {
    headers: s.headers,
    redirect: "error",
    signal: AbortSignal.timeout(4000),
  });
  if (!res.ok) throw Error("Room unavailable");
  const groups = await res.json();
  if (!Array.isArray(groups) || !groups.every((g) => typeof g === "string")) throw Error("Invalid room");
  s.groups = groups;
  s.refreshed = Date.now();
}

function send(s, group) {
  s.pending = s.pending
    .then(async () => {
      if (group !== null && session !== s) return;
      const res = await fetch(s.url + "/edit", {
        method: "POST",
        headers: s.headers,
        redirect: "error",
        signal: AbortSignal.timeout(3000),
        body: JSON.stringify({ id: s.id, name: s.name, group }),
      });
      if (!res.ok) throw Error();
    })
    .catch(() => {
      if (session !== s || s.offline) return;
      s.offline = true;
      s.status.text = "Plotline · Reconnecting";
      const check = async () => {
        if (session !== s) return;
        try {
          await getGroups(s);
          if (session !== s) return;
          s.offline = false;
          s.last = 0;
          s.status.text = "Plotline · Sharing " + s.folder.name;
        } catch {
          if (session === s) retry = setTimeout(check, 10000);
        }
      };
      check();
    });
  return s.pending;
}

async function stop(forget = true) {
  if (reconnect) {
    clearTimeout(reconnect);
    reconnect = undefined;
  }
  if (retry) {
    clearTimeout(retry);
    retry = undefined;
  }
  const s = session;
  session = undefined;
  if (s) {
    s.status.dispose();
    await send(s, null);
  }
  if (forget && context.secrets) {
    for (const f of workspace.workspaceFolders ?? []) await context.secrets.delete(key(f));
  }
}

async function joinRoom(link, folder, savedName) {
  folder = folder ?? (await chooseFolder());
  if (!folder || !workspace.isTrusted) return;
  const input =
    link ?? (await window.showInputBox({ password: true, prompt: "Paste the private Plotline invite link" }));
  if (!input) return;
  const parsed = parseInvite(input.trim());
  if (!parsed) return window.showErrorMessage("Invalid Plotline invite.");
  const name =
    savedName ??
    (await window.showInputBox({
      prompt: "Share your alias and edited folder in " + folder.name + " with " + parsed.url,
      validateInput: (t) =>
        /^[\p{L}\p{N} ._-]{1,24}$/u.test(t) && t.trim() ? null : "Enter a short alias (1–24 characters).",
    }));
  if (!name) return;
  const s = {
    url: parsed.url,
    headers: { Authorization: "Bearer " + parsed.token },
    name,
    folder,
    id: randomBytes(16).toString("hex"),
    pending: Promise.resolve(),
    last: 0,
  };
  try {
    await getGroups(s);
  } catch {
    if (savedName) {
      if (!session && reconnect) reconnect = setTimeout(() => restore(), 15000);
      return;
    }
    return window.showErrorMessage("Room unavailable. Check the invite and private network.");
  }
  if (savedName && (!reconnect || session)) return;
  if (!savedName) {
    const persist = context.secrets
      ? await window.showQuickPick(["Share once", "Reconnect automatically in this workspace"], {
          title: "Plotline · " + folder.name,
        })
      : "Share once";
    if (!persist) return;
    await stop();
    if (persist !== "Share once") await context.secrets.store(key(folder), JSON.stringify({ input, name }));
  }
  const status = window.createStatusBarItem(vscode.StatusBarAlignment.Left, 50);
  status.command = "plotline.stop";
  status.text = "Plotline · Sharing " + folder.name;
  status.tooltip = "Stop sharing and forget this invitation";
  status.show();
  session = { ...s, status };
}

async function restore() {
  if (!workspace.isTrusted || !context.secrets || session) return;
  for (const folder of workspace.workspaceFolders ?? []) {
    const saved = await context.secrets.get(key(folder));
    if (saved && reconnect) {
      const { input, name } = JSON.parse(saved);
      return joinRoom(input, folder, name);
    }
  }
}

function edited({ document, contentChanges }) {
  const s = session;
  if (
    !s ||
    s.offline ||
    !contentChanges.length ||
    document !== window.activeTextEditor?.document ||
    workspace.getWorkspaceFolder(document.uri) !== s.folder ||
    document.uri.scheme !== s.folder.uri.scheme
  )
    return;
  if (Date.now() - s.refreshed > 30000) {
    s.refreshed = Date.now();
    getGroups(s).catch(() => {
      s.refreshed = 0;
    });
  }
  const path = workspace.asRelativePath(document.uri, false).replaceAll("\\", "/");
  const parts = path.split("/");
  parts.pop();
  if (parts.some((p) => p === ".git" || p === "..")) return;
  let group = parts.join("/");
  if (parts.length) {
    while (parts.length && !s.groups.includes(group)) {
      parts.pop();
      group = parts.join("/");
    }
    if (!parts.length) group = "*";
  }
  if (!s.groups.includes(group) || (s.group === group && Date.now() - s.last < 2000)) return;
  s.last = Date.now();
  s.group = group;
  return send(s, group);
}

exports.activate = (ctx) => {
  context = ctx;
  for (const [id, fn] of Object.entries({
    join: () => joinRoom(),
    stop: () => stop(),
    host: () => host(),
    rotate: () => host(true),
    end,
    copyInvite,
  }))
    ctx.subscriptions.push(commands.registerCommand("plotline." + id, fn));
  ctx.subscriptions.push(workspace.onDidChangeTextDocument(edited));
  if (ctx.secrets) reconnect = setTimeout(restore, 500);
};

exports.deactivate = () => {
  end();
  return stop(false);
};
