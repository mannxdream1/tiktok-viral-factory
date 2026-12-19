// The only things the pages can ask the desktop app to do: download a video link with the computer's yt-dlp and read it back,
// speak lines with the computer's voices (voice-over), and run batch downloads (ffmpeg + ZIP) as a native job.
const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("MXDesktop", {
  ytCheck: () => ipcRenderer.invoke("yt:check"),
  ytFetch: (url, opts) => ipcRenderer.invoke("yt:fetch", url, opts),
  ytRead: (file) => ipcRenderer.invoke("yt:read", file),
  ytDone: (dir) => ipcRenderer.invoke("yt:done", dir),
  ytCancel: () => ipcRenderer.invoke("yt:cancel"),
  ttsVoices: () => ipcRenderer.invoke("tts:voices"),
  ttsSynth: (voice, text, speed) => ipcRenderer.invoke("tts:synth", voice, text, speed),
  ttsStartServer: () => ipcRenderer.invoke("tts:start"),
  // batch downloads: a native ffmpeg + ZIP job in a private temp folder, saved to Downloads
  expCheck: () => ipcRenderer.invoke("exp:check"),
  expBegin: (id) => ipcRenderer.invoke("exp:begin", id),
  expPut: (id, name, bytes, append) => ipcRenderer.invoke("exp:put", id, name, bytes, append),
  expConvert: (id, inName, outName, short, seconds) => ipcRenderer.invoke("exp:convert", id, inName, outName, short, seconds),
  expZip: (id, names, zipName) => ipcRenderer.invoke("exp:zip", id, names, zipName),
  expSave: (id, name, asName) => ipcRenderer.invoke("exp:save", id, name, asName),
  expCancel: (id) => ipcRenderer.invoke("exp:cancel", id),
  expEnd: (id) => ipcRenderer.invoke("exp:end", id),
  expReveal: (p) => ipcRenderer.invoke("exp:reveal", p),
  setBadge: (n) => ipcRenderer.invoke("app:badge", n),
  focusApp: () => ipcRenderer.invoke("app:focus"),
  onExpProgress: (fn) => { const h = (_e, id, name, f) => fn(id, name, f); ipcRenderer.on("exp:progress", h); return () => ipcRenderer.removeListener("exp:progress", h); },
  onYtProgress: (fn) => { const h = (_e, pct, msg) => fn(pct, msg); ipcRenderer.on("yt:progress", h); return () => ipcRenderer.removeListener("yt:progress", h); },
});
