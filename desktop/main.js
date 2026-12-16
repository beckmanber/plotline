/** The desktop app: a start page to choose a project, and its film below a slim title bar. */
import { app, BrowserWindow, dialog, ipcMain, Menu, protocol, shell, WebContentsView } from "electron";
import { realpath, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { renderPage } from "../dist/page.js";
import { makeFilms, projects, revision } from "../dist/projects.js";
import { explain } from "./errors.js";
import { nameOf, recentProjects } from "./recent.js";

const FILM = "plotline://film/";
const BAR = 44;
const REFRESH = 3000;
const here = (name) => fileURLToPath(new URL(name, import.meta.url));

protocol.registerSchemesAsPrivileged([{ scheme: "plotline", privileges: { standard: true, secure: true } }]);
app.setName("plotline");
// Apps opened from the Finder do not get the terminal's PATH, where Homebrew keeps git.
process.env.PATH += ":/opt/homebrew/bin:/usr/local/bin";

let window;
let view; // Shows the film, with no access to the app.
let project; // What is on screen: { root, name, repos, tips, page }
let reading = ""; // Name of the project being read
let problem = "";
let live = false;
let request = 0;
const recent = recentProjects(join(app.getPath("userData"), "projects.json"));

function publish() {
  const state = { project: project?.name ?? "", reading, problem, live, recent: recent.list() };
  window?.webContents.send("state", state);
  window?.setTitle(project?.name ?? "plotline");
  buildMenu();
}

const readTips = (repos) =>
  Promise.all(repos.map((repo) => revision(repo).catch(() => ""))).then((tips) => tips.join());

async function film(repos) {
  const tips = await readTips(repos);
  return { tips, page: await renderPage(...(await makeFilms(repos, {}))) };
}

async function openProject(path) {
  const turn = ++request;
  closeFilm();
  reading = nameOf(path);
  publish();
  try {
    const root = await realpath(path);
    const repos = await projects(root);
    const next = { root, name: nameOf(root), repos, ...(await film(repos)) };
    if (turn !== request) return;
    project = next;
    recent.add(root);
    showFilm();
  } catch (error) {
    if (turn !== request) return;
    problem = explain(error, path);
  }
  reading = "";
  publish();
}

async function chooseProject() {
  const { filePaths } = await dialog.showOpenDialog(window, {
    buttonLabel: "Film",
    message: "Choose a git project, or a folder with several",
    properties: ["openDirectory"],
  });
  if (filePaths[0]) await openProject(filePaths[0]);
}

function backToProjects() {
  request++;
  closeFilm();
  publish();
}

function closeFilm() {
  if (view) {
    window.contentView.removeChildView(view);
    view.webContents.close();
  }
  view = project = undefined;
  live = false;
  reading = problem = "";
}

function showFilm() {
  view = new WebContentsView({ webPreferences: { sandbox: true } });
  view.setBackgroundColor("#07080b");
  window.contentView.addChildView(view);
  placeFilm();
  view.webContents.loadURL(FILM);
  view.webContents.focus();
}

/** The film fills the window in full screen, where the title bar is gone. */
function placeFilm() {
  const { width, height } = window.getContentBounds();
  const top = window.isFullScreen() ? 0 : BAR;
  view?.setBounds({ x: 0, y: top, width, height: height - top });
}

const inFilm = (code) => view.webContents.executeJavaScript(code);
const isRecording = () => inFilm(`$("video").disabled`).catch(() => false);
const showLatest = () => inFilm("if (!overview) setAmbient(true)").catch(() => {});

function setLive(on) {
  if (!project) return;
  live = on;
  if (live) showLatest();
  publish();
}

let refreshing = false;
async function refresh() {
  const shown = project;
  if (!live || refreshing) return;
  refreshing = true;
  try {
    const changed = (await readTips(shown.repos)) !== shown.tips;
    // Reloading would throw away a video being recorded, or close the panel someone is reading.
    if (changed && !(await inFilm(`$("video").disabled || panel.open`))) {
      const next = await film(shown.repos);
      if (project === shown && live) {
        Object.assign(shown, next);
        view.webContents.once("did-finish-load", showLatest);
        view.webContents.reload();
      }
    }
  } catch (error) {
    // A commit may be half written. The next round tries again.
    console.error("Refresh failed:", error.message);
  }
  refreshing = false;
}

async function savePage() {
  const { name, page } = project;
  const { filePath } = await dialog.showSaveDialog(window, {
    defaultPath: join(app.getPath("downloads"), `${name}-plotline.html`),
  });
  if (!filePath) return;
  await writeFile(filePath, page).catch((error) =>
    dialog.showErrorBox("The page was not saved", explain(error, filePath)),
  );
}

function buildMenu() {
  const recents = recent.list().map(({ name, path }) => ({ label: name, click: () => openProject(path) }));
  const open = !!project;
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      { role: "appMenu" },
      {
        label: "File",
        submenu: [
          { label: "Open Project…", accelerator: "CmdOrCtrl+O", click: chooseProject },
          { label: "Open Recent", enabled: recents.length > 0, submenu: recents },
          { type: "separator" },
          { label: "Save as Web Page…", accelerator: "CmdOrCtrl+S", enabled: open, click: savePage },
          { type: "separator" },
          { role: "close" },
        ],
      },
      { role: "editMenu" },
      {
        label: "View",
        submenu: [
          {
            label: "Back to Projects",
            accelerator: "CmdOrCtrl+[",
            enabled: open || !!reading,
            click: backToProjects,
          },
          {
            label: "Live",
            type: "checkbox",
            accelerator: "CmdOrCtrl+L",
            checked: live,
            enabled: open,
            click: () => setLive(!live),
          },
          { type: "separator" },
          { role: "togglefullscreen" },
        ],
      },
      { role: "windowMenu" },
      {
        role: "help",
        submenu: [
          {
            label: "plotline on GitHub",
            click: () => shell.openExternal("https://github.com/beckmanber/plotline"),
          },
        ],
      },
    ]),
  );
}

function createWindow() {
  window = new BrowserWindow({
    width: 1280,
    height: 844,
    minWidth: 640,
    minHeight: 480,
    title: "plotline",
    titleBarStyle: "hiddenInset",
    trafficLightPosition: { x: 16, y: 15 },
    backgroundColor: "#07080b",
    webPreferences: { preload: here("preload.cjs"), sandbox: true },
  });
  window.on("resize", placeFilm);
  for (const change of ["enter-full-screen", "leave-full-screen"]) window.on(change, placeFilm);
  // A hidden window stops drawing, which would freeze the video being recorded.
  window.on("blur", async () => {
    if (view) view.webContents.setBackgroundThrottling(!(await isRecording()));
  });
  window.on("closed", () => app.quit());
  window.loadFile(here("start.html"));
}

// Both pages stay where they are: no new windows, no links out, no permissions.
app.on("web-contents-created", (_, contents) => {
  contents.setWindowOpenHandler(() => ({ action: "deny" }));
  contents.on("will-navigate", (event) => {
    if (!event.url.startsWith(FILM)) event.preventDefault();
  });
  contents.session.setPermissionRequestHandler((_, permission, answer) => answer(false));
});

ipcMain.on("ready", publish);
ipcMain.on("choose", chooseProject);
ipcMain.on("open", (_, path) => openProject(path));
ipcMain.on("back", backToProjects);
ipcMain.on("live", () => setLive(!live));

// A folder dropped on the Dock icon can arrive before the window exists.
let dropped;
app.on("open-file", (event, path) => {
  event.preventDefault();
  if (window) openProject(path);
  else dropped = path;
});

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on("second-instance", () => window?.focus());
  app.on("window-all-closed", () => app.quit());
  // Not awaited: Electron is only ready after this file has finished loading.
  app.whenReady().then(start);
}

function start() {
  protocol.handle(
    "plotline",
    () => new Response(project?.page ?? "", { headers: { "Content-Type": "text/html; charset=utf-8" } }),
  );
  createWindow();
  setInterval(refresh, REFRESH);
  if (dropped) window.webContents.once("did-finish-load", () => openProject(dropped));
}
