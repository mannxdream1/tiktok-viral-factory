// MmannXdream desktop app: a locked-down window around the bundled web app (web/), fully offline.
const { app, BrowserWindow, shell, Menu, session } = require("electron");
const path = require("node:path");

function createWindow() {
  const win = new BrowserWindow({
    width: 1400, height: 900, minWidth: 380, minHeight: 600, backgroundColor: "#05020c", title: "MmannXdream",
    icon: path.join(__dirname, "web", "icons", "icon-512.png"),
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  win.loadFile(path.join(__dirname, "web", "index.html"));
  // Links to other websites (GitHub downloads, tool sites) open in the normal browser, never inside the app.
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: "deny" }; });
  win.webContents.on("will-navigate", (e, url) => { if (!url.startsWith("file:")) { e.preventDefault(); if (/^https?:/.test(url)) shell.openExternal(url); } });
}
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
