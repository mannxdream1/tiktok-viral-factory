// Downloads a video (and YouTube's captions) with yt-dlp installed on the user's computer.
// Used by the desktop app's main process; plain Node so it can be tested without Electron.
const { spawn } = require("node:child_process");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");

const TMP_PREFIX = path.join(os.tmpdir(), "mx-yt-");

function findTool(name) {
  const exts = process.platform === "win32" ? [".exe", ".cmd", ""] : [""];
  const dirs = [...(process.env.PATH || "").split(path.delimiter), "/opt/homebrew/bin", "/usr/local/bin", "/usr/bin",
    path.join(os.homedir(), ".local", "bin"), path.join(process.env.LOCALAPPDATA || "", "Microsoft", "WinGet", "Links"),
    path.join(process.env.APPDATA || "", "Python", "Scripts")].filter(Boolean);
  for (const d of dirs) for (const e of exts) { const p = path.join(d, name + e); try { if (fs.statSync(p).isFile()) return p; } catch (err) {} }
  return null;
}

function check() { return { ytdlp: findTool("yt-dlp"), ffmpeg: findTool("ffmpeg") }; }

const okUrl = (u) => { try { const x = new URL(u); return x.protocol === "https:" || x.protocol === "http:"; } catch (e) { return false; } };

// Returns { title, videoPath, size, subs (VTT text or ""), dir }. onProgress(percent, message).
function fetch(url, { maxHeight = 720, langs = "en,en-orig,en-US,en-GB,hi,hi-orig" } = {}, onProgress = () => {}, signal) {
  return new Promise((resolve, reject) => {
    if (!okUrl(url)) return reject(new Error("That isn't a web link."));
    const { ytdlp, ffmpeg } = check();
    if (!ytdlp) return reject(Object.assign(new Error("yt-dlp isn't installed on this computer."), { code: "NO_YTDLP" }));
    const dir = fs.mkdtempSync(TMP_PREFIX);
    const h = Math.max(240, Math.min(1080, maxHeight | 0));
    const fmt = ffmpeg ? `bv*[height<=${h}][ext=mp4]+ba[ext=m4a]/b[height<=${h}][ext=mp4]/b[height<=${h}]/b` : `b[height<=${h}][ext=mp4]/b[ext=mp4]/b`;
    const args = ["--no-playlist", "--no-part", "--newline", "--progress", "--no-simulate", "--print", "TITLE:%(title)s", "--print", "after_move:FILE:%(filepath)s",
      "-f", fmt, "-o", path.join(dir, "video.%(ext)s"), "--write-subs", "--write-auto-subs", "--sub-langs", langs, "--sub-format", "vtt", "--sleep-subtitles", "1"];
    if (ffmpeg) args.push("--merge-output-format", "mp4", "--ffmpeg-location", ffmpeg);
    args.push("--", url);
    const p = spawn(ytdlp, args, { windowsHide: true });
    let title = "", file = "", err = "";
    const onLine = (line) => {
      const m = line.match(/\[download\]\s+([\d.]+)%/); if (m) return onProgress(Math.min(99, parseFloat(m[1])), "Downloading");
      if (line.startsWith("TITLE:")) title = line.slice(6).trim();
      else if (line.startsWith("FILE:")) file = line.slice(5).trim();
      else if (/\[Merger\]|Merging/.test(line)) onProgress(99, "Joining video and audio");
    };
    let buf = ""; p.stdout.on("data", (d) => { buf += d; let i; while ((i = buf.indexOf("\n")) >= 0) { onLine(buf.slice(0, i).trim()); buf = buf.slice(i + 1); } });
    p.stderr.on("data", (d) => { err += d; String(d).split("\n").forEach((l) => onLine(l.trim())); });
    if (signal) signal.addEventListener("abort", () => p.kill());
    p.on("error", (e) => reject(e));
    p.on("close", (code) => {
      if (buf) onLine(buf.trim());
      const files = fs.readdirSync(dir).map((f) => path.join(dir, f));
      const video = (file && fs.existsSync(file)) ? file : files.filter((f) => /\.(mp4|webm|mkv|mov)$/i.test(f)).sort((a, b) => fs.statSync(b).size - fs.statSync(a).size)[0];
      const subsOnly = video && code !== 0 && /subtitle/i.test(err) && !/ERROR:(?![^\n]*subtitle)/i.test(err);
      if ((code !== 0 && !subsOnly) || !video) {
        const msg = /not a bot|Sign in/i.test(err) ? "YouTube asked to confirm you're not a bot. Open the video in your browser once, wait a minute, then try again." :
          /Private video|members-only|This live event/i.test(err) ? "This video isn't available to download (private, members-only or still live)." :
          (err.split("\n").filter((l) => /ERROR/.test(l)).pop() || "yt-dlp couldn't download this video.").replace(/^.*ERROR:\s*/, "");
        return reject(new Error(msg));
      }
      const vtts = files.filter((f) => f.endsWith(".vtt")).sort((a, b) => (/\.en/.test(b) ? 1 : 0) - (/\.en/.test(a) ? 1 : 0));
      resolve({ title: title || path.basename(video), videoPath: video, size: fs.statSync(video).size, subs: vtts[0] ? fs.readFileSync(vtts[0], "utf8") : "", dir });
    });
  });
}

const isOurs = (p) => path.resolve(p).startsWith(TMP_PREFIX);
function cleanup(dir) { if (dir && isOurs(dir)) fs.rmSync(dir, { recursive: true, force: true }); }

module.exports = { check, fetch, isOurs, cleanup, findTool };

if (require.main === module) {   // node ytdl.js <url>
  fetch(process.argv[2], { maxHeight: +process.argv[3] || 360 }, (p, m) => process.stdout.write(`\r${m} ${p.toFixed(0)}%   `))
    .then((r) => { console.log("\n", { ...r, subs: r.subs.slice(0, 120) }); cleanup(r.dir); }, (e) => { console.error("\nERROR", e.message); process.exit(1); });
}
