// The only things the start page can ask of the app.
const { contextBridge, ipcRenderer, webUtils } = require("electron");

contextBridge.exposeInMainWorld("plotline", {
  onState(show) {
    ipcRenderer.on("state", (_, state) => show(state));
    ipcRenderer.send("ready");
  },
  choose: () => ipcRenderer.send("choose"),
  open: (path) => ipcRenderer.send("open", path),
  openDropped: (file) => ipcRenderer.send("open", webUtils.getPathForFile(file)),
  back: () => ipcRenderer.send("back"),
  live: () => ipcRenderer.send("live"),
});
