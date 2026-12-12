// MmannXdream desktop app: a locked-down window around the bundled web app (web/), fully offline.
const { app, BrowserWindow, shell, Menu, session, ipcMain } = require("electron");
const fs = require("node:fs");
const ytdl = require("./ytdl");
const path = require("node:path");

function createWindow() {
  const win = new BrowserWindow({
    width: 1400, height: 900, minWidth: 380, minHeight: 600, backgroundColor: "#05020c", title: "MmannXdream",
    icon: path.join(__dirname, "web", "icons", "icon-512.png"),
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, preload: path.join(__dirname, "preload.js"), backgroundThrottling: false, autoplayPolicy: "no-user-gesture-required" },
  });
  win.loadFile(path.join(__dirname, "web", "index.html"));
  // Links to other websites (GitHub downloads, tool sites) open in the normal browser, never inside the app.
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: "deny" }; });
  win.webContents.on("will-navigate", (e, url) => { if (!url.startsWith("file:")) { e.preventDefault(); if (/^https?:/.test(url)) shell.openExternal(url); } });
}
// YouTube links for auto-clipping: yt-dlp on this computer downloads the video and its captions to a temp folder.
let ytJob = null;
const fromApp = (e) => (e.senderFrame && e.senderFrame.url || "").startsWith("file:");
ipcMain.handle("yt:check", (e) => { if (!fromApp(e)) return null; const c = ytdl.check(); return { ytdlp: !!c.ytdlp, ffmpeg: !!c.ffmpeg, platform: process.platform }; });
ipcMain.handle("yt:fetch", async (e, url, opts = {}) => {
  if (!fromApp(e)) throw new Error("Not allowed.");
  if (ytJob) ytJob.abort();
  ytJob = new AbortController();
  try { return await ytdl.fetch(String(url), { maxHeight: Number(opts.maxHeight) || 720 }, (pct, msg) => e.sender.send("yt:progress", pct, msg), ytJob.signal); }
  finally { ytJob = null; }
});
ipcMain.handle("yt:cancel", () => { if (ytJob) ytJob.abort(); });
ipcMain.handle("yt:read", async (e, file) => {
  if (!fromApp(e) || !ytdl.isOurs(String(file))) throw new Error("Not allowed.");
  if (fs.statSync(file).size > 2.5e9) throw new Error("The video is over 2.5 GB. Pick a lower quality or a shorter video.");
  return fs.promises.readFile(file);
});
ipcMain.handle("yt:done", (e, dir) => { if (fromApp(e)) ytdl.cleanup(String(dir)); });
// Voice-over: the computer's own voices, and starting the mxvoice HD voice server if it's installed.
const tts = require("./tts");
ipcMain.handle("tts:voices", (e) => { if (!fromApp(e)) throw new Error("Not allowed."); return tts.voices().catch(() => []); });
ipcMain.handle("tts:synth", (e, voice, text, speed) => { if (!fromApp(e)) throw new Error("Not allowed."); return tts.synth(String(voice), String(text), Number(speed) || 1); });
ipcMain.handle("tts:start", (e) => { if (!fromApp(e)) throw new Error("Not allowed."); return tts.startServer(); });
app.on("will-quit", () => tts.stopServer());
app.on("will-quit", () => { try { for (const d of fs.readdirSync(require("node:os").tmpdir())) if (d.startsWith("mx-yt-")) ytdl.cleanup(require("node:path").join(require("node:os").tmpdir(), d)); } catch (err) {} });

app.whenReady().then(() => {
  // Only the bundled pages may ask for the microphone (voice prompts) and clipboard; nothing else is granted.
  const local = (wc, origin) => (origin || (wc && wc.getURL()) || "").startsWith("file:");
  session.defaultSession.setPermissionRequestHandler((wc, perm, cb, details) => {
    const audioOnly = perm === "media" && (details.mediaTypes || []).every((t) => t === "audio");
    cb(local(wc, details.requestingUrl) && (audioOnly || perm === "clipboard-sanitized-write"));
  });
  session.defaultSession.setPermissionCheckHandler((wc, perm, origin) => local(wc, origin) && (perm === "media" || perm === "clipboard-sanitized-write"));
  if (process.platform !== "darwin") Menu.setApplicationMenu(null);
  createWindow();
  app.on("activate", () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });
