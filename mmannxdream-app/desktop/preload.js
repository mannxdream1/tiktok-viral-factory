// The only things the pages can ask the desktop app to do: download a video link with the computer's yt-dlp and read it back.
const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("MXDesktop", {
  ytCheck: () => ipcRenderer.invoke("yt:check"),
  ytFetch: (url, opts) => ipcRenderer.invoke("yt:fetch", url, opts),
  ytRead: (file) => ipcRenderer.invoke("yt:read", file),
  ytDone: (dir) => ipcRenderer.invoke("yt:done", dir),
  ytCancel: () => ipcRenderer.invoke("yt:cancel"),
  onYtProgress: (fn) => { const h = (_e, pct, msg) => fn(pct, msg); ipcRenderer.on("yt:progress", h); return () => ipcRenderer.removeListener("yt:progress", h); },
});
