// Batch downloads in the desktop app: a native background job. Each batch gets a private temp folder (only this user
// can read it); videos are converted with the computer's ffmpeg, packed into a ZIP (stored, ZIP64 when needed) and
// saved to the Downloads folder. Temp folders are removed when the batch ends, and any left over after 24 hours are
// removed when the app starts.
const fs = require("node:fs"), fsp = require("node:fs/promises"), path = require("node:path"), os = require("node:os");
const { spawn } = require("node:child_process");
const { findTool } = require("./ytdl");

const ROOT = path.join(os.tmpdir(), "mmannxdream-export");
const KEEP_MS = 24 * 3600 * 1000;
const jobs = new Map();   // id -> { dir, proc, cancelled }
const okId = (id) => /^[a-z0-9]{6,40}$/.test(String(id));
const okName = (n) => /^[\w.-]{1,120}$/.test(String(n)) && !/^\.+$/.test(String(n));
function job(id) { if (!okId(id)) throw new Error("Bad batch id."); const j = jobs.get(id); if (!j) throw new Error("That download batch has ended."); return j; }
const file = (j, n) => { if (!okName(n)) throw new Error("Bad file name."); return path.join(j.dir, n); };

function check() { return { ffmpeg: !!findTool("ffmpeg") }; }
async function begin(id) {
  if (!okId(id)) throw new Error("Bad batch id.");
  await fsp.mkdir(ROOT, { recursive: true, mode: 0o700 });
  const dir = path.join(ROOT, id); await fsp.mkdir(dir, { recursive: true, mode: 0o700 });
  jobs.set(id, { dir, proc: null, cancelled: false }); return true;
}
async function put(id, name, bytes, append) {
  const j = job(id); if (j.cancelled) throw new Error("Cancelled.");
  await (append ? fsp.appendFile : fsp.writeFile)(file(j, name), Buffer.from(bytes), { mode: 0o600 }); return true;
}
// convert to a short side of `short` pixels (0 = keep), same container as the output name's extension
function convert(id, inName, outName, short, seconds, onProgress) {
  const j = job(id); const ff = findTool("ffmpeg"); if (!ff) return Promise.reject(new Error("ffmpeg isn't installed on this computer."));
  const src = file(j, inName), out = file(j, outName); const webm = /\.webm$/i.test(outName);
  const args = ["-hide_banner", "-nostdin", "-y", "-i", src];
  if (short > 0) args.push("-vf", `scale=w='if(lt(iw\\,ih)\\,${short}\\,-2)':h='if(lt(iw\\,ih)\\,-2\\,${short})':flags=lanczos`);
  if (webm) args.push("-c:v", "libvpx-vp9", "-row-mt", "1", "-deadline", "realtime", "-cpu-used", "6", "-b:v", "0", "-crf", "30", "-c:a", "libopus", "-b:a", "160k");
  else args.push("-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart");
  args.push("-progress", "pipe:1", "-nostats", out);
  return new Promise((ok, no) => {
    const p = spawn(ff, args, { stdio: ["ignore", "pipe", "pipe"] }); j.proc = p; let err = "";
    p.stdout.on("data", (d) => { const m = /out_time_(?:us|ms)=(\d+)/.exec(String(d)); if (m && seconds > 0) onProgress(Math.min(0.99, +m[1] / 1e6 / seconds)); });
    p.stderr.on("data", (d) => { err = (err + d).slice(-2000); });
    p.on("error", (e) => no(e));
    p.on("close", (code) => { j.proc = null; if (j.cancelled) return no(new Error("Cancelled."));
      if (code === 0) { onProgress(1); return ok({ size: fs.statSync(out).size }); }
      const nospace = /No space left/i.test(err); no(new Error(nospace ? "Not enough free disk space for this conversion." : "ffmpeg couldn't convert this video: " + (err.trim().split("\n").pop() || "code " + code))); });
  });
}
// ---- ZIP writer (stored) ----
const CRC_T = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
async function crcOf(p, j) { let c = 0xffffffff; for await (const chunk of fs.createReadStream(p, { highWaterMark: 4 << 20 })) { if (j.cancelled) throw new Error("Cancelled."); for (let i = 0; i < chunk.length; i++) c = CRC_T[(c ^ chunk[i]) & 255] ^ (c >>> 8); } return (c ^ 0xffffffff) >>> 0; }
function u64(b, p, n) { b.writeUInt32LE(n % 4294967296, p); b.writeUInt32LE(Math.floor(n / 4294967296), p + 4); }
function uniquePath(dir, name) { let p = path.join(dir, name); const ext = path.extname(name), base = name.slice(0, name.length - ext.length); for (let i = 2; fs.existsSync(p); i++) p = path.join(dir, `${base} (${i})${ext}`); return p; }
async function zip(id, names, zipName, downloads, onProgress) {
  const j = job(id); if (!okName(zipName)) throw new Error("Bad file name.");
  const dest = uniquePath(downloads, zipName); const tmp = dest + ".part"; const out = fs.createWriteStream(tmp, { mode: 0o644 });
  const write = (b) => new Promise((ok, no) => out.write(b, (e) => (e ? no(e) : ok())));
  const M = 0xffffffff; const now = new Date(); const tm = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1), dt = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  const cd = []; let off = 0; const sizes = names.map((n) => fs.statSync(file(j, n)).size); const total = sizes.reduce((a, b) => a + b, 0) || 1; let done = 0;
  try {
    for (let i = 0; i < names.length; i++) {
      const p = file(j, names[i]); const size = sizes[i]; const crc = await crcOf(p, j); const name = Buffer.from(names[i], "utf8"); const big = size >= M;
      const h = Buffer.alloc(30 + name.length + (big ? 20 : 0));
      h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(big ? 45 : 20, 4); h.writeUInt16LE(0x0800, 6); h.writeUInt16LE(0, 8); h.writeUInt16LE(tm, 10); h.writeUInt16LE(dt, 12); h.writeUInt32LE(crc, 14);
      h.writeUInt32LE(big ? M : size, 18); h.writeUInt32LE(big ? M : size, 22); h.writeUInt16LE(name.length, 26); h.writeUInt16LE(big ? 20 : 0, 28); name.copy(h, 30);
      if (big) { const q = 30 + name.length; h.writeUInt16LE(1, q); h.writeUInt16LE(16, q + 2); u64(h, q + 4, size); u64(h, q + 12, size); }
      await write(h);
      for await (const chunk of fs.createReadStream(p, { highWaterMark: 4 << 20 })) { if (j.cancelled) throw new Error("Cancelled."); await write(chunk); done += chunk.length; onProgress(done / total); }
      cd.push({ name, crc, size, off }); off += h.length + size;
    }
    const cdStart = off; let cdSize = 0;
    for (const e of cd) { const n64 = e.size >= M || e.off >= M; const h = Buffer.alloc(46 + e.name.length + (n64 ? 28 : 0));
      h.writeUInt32LE(0x02014b50, 0); h.writeUInt16LE((3 << 8) | 45, 4); h.writeUInt16LE(n64 ? 45 : 20, 6); h.writeUInt16LE(0x0800, 8); h.writeUInt16LE(0, 10); h.writeUInt16LE(tm, 12); h.writeUInt16LE(dt, 14);
      h.writeUInt32LE(e.crc, 16); h.writeUInt32LE(n64 ? M : e.size, 20); h.writeUInt32LE(n64 ? M : e.size, 24); h.writeUInt16LE(e.name.length, 28); h.writeUInt16LE(n64 ? 28 : 0, 30);
      h.writeUInt32LE(0o100644 * 65536, 38); h.writeUInt32LE(n64 ? M : e.off, 42); e.name.copy(h, 46);
      if (n64) { const q = 46 + e.name.length; h.writeUInt16LE(1, q); h.writeUInt16LE(24, q + 2); u64(h, q + 4, e.size); u64(h, q + 12, e.size); u64(h, q + 20, e.off); }
      await write(h); cdSize += h.length; }
    const big = cd.length >= 0xffff || cdStart >= M || cdSize >= M;
    if (big) { const z = Buffer.alloc(56); z.writeUInt32LE(0x06064b50, 0); u64(z, 4, 44); z.writeUInt16LE(45, 12); z.writeUInt16LE(45, 14); u64(z, 24, cd.length); u64(z, 32, cd.length); u64(z, 40, cdSize); u64(z, 48, cdStart);
      const l = Buffer.alloc(20); l.writeUInt32LE(0x07064b50, 0); u64(l, 8, cdStart + cdSize); l.writeUInt32LE(1, 16); await write(z); await write(l); }
    const e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(Math.min(cd.length, 0xffff), 8); e.writeUInt16LE(Math.min(cd.length, 0xffff), 10); e.writeUInt32LE(big ? M : cdSize, 12); e.writeUInt32LE(big ? M : cdStart, 16); await write(e);
    await new Promise((ok, no) => out.end((er) => (er ? no(er) : ok())));
    await fsp.rename(tmp, dest); return { path: dest, size: fs.statSync(dest).size };
  } catch (err) { out.destroy(); await fsp.rm(tmp, { force: true }); if (/ENOSPC/.test(err.code || err.message)) throw new Error("Not enough free disk space for the ZIP."); throw err; }
}
// one file: copy it to Downloads
async function save(id, name, asName, downloads) { const j = job(id); if (!okName(asName)) throw new Error("Bad file name."); const dest = uniquePath(downloads, asName); await fsp.copyFile(file(j, name), dest); return { path: dest, size: fs.statSync(dest).size }; }
function cancel(id) { const j = jobs.get(id); if (!j) return; j.cancelled = true; if (j.proc) try { j.proc.kill("SIGKILL"); } catch (e) {} }
async function end(id) { const j = jobs.get(id); if (!j) return; jobs.delete(id); if (j.proc) try { j.proc.kill("SIGKILL"); } catch (e) {} await fsp.rm(j.dir, { recursive: true, force: true }); }
async function sweep() { try { for (const d of await fsp.readdir(ROOT)) { const p = path.join(ROOT, d); const st = await fsp.stat(p); if (Date.now() - st.mtimeMs > KEEP_MS && !jobs.has(d)) await fsp.rm(p, { recursive: true, force: true }); } } catch (e) {} }
module.exports = { check, begin, put, convert, zip, save, cancel, end, sweep, ROOT };
