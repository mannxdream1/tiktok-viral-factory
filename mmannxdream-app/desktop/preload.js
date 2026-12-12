// The only things the pages can ask the desktop app to do: download a video link with the computer's yt-dlp and read it back,
// and speak lines with the computer's voices (voice-over).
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
  onYtProgress: (fn) => { const h = (_e, pct, msg) => fn(pct, msg); ipcRenderer.on("yt:progress", h); return () => ipcRenderer.removeListener("yt:progress", h); },
});
