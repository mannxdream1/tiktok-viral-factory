// MXExport: batch downloads of made videos. Converts each video to the chosen resolution and packs several into one ZIP.
// In the desktop app the work runs as a native job (the computer's ffmpeg, in a private temp folder) when ffmpeg is
// installed; otherwise the video is redrawn at the new size on this device and re-recorded (real time, like the upscaler).
// Nothing is uploaded anywhere: the videos, the temporary files and the ZIP stay on this device.
(function () {
  "use strict";
  const TARGETS = [
    { id: "original", label: "Original", short: 0, tag: "original" },
    { id: "1080p", label: "1080p", short: 1080, tag: "1080p" },
    { id: "4k", label: "4K", short: 2160, tag: "4k" },
    { id: "8k", label: "8K", short: 4320, tag: "8k" },
  ];
  const abortErr = () => { const e = new Error("Cancelled."); e.cancelled = true; return e; };
  const even = (n) => Math.max(2, Math.round(n / 2) * 2);
  // the output size for a target: the short side becomes 1080/2160/4320, the shape stays the same
  function dims(w, h, short) { if (!short || !w || !h) return { w, h }; const k = short / Math.min(w, h); return { w: even(w * k), h: even(h * k) }; }
  const D = () => window.MXDesktop;

  // ---------- what this device can make ----------
  let capsP = null;
  function caps() {
    return capsP || (capsP = (async () => {
      const out = { original: true, "1080p": true, "4k": true, "8k": false, native: false, why: {} };
      if (D() && D().expCheck) { try { const c = await D().expCheck(); if (c && c.ffmpeg) { out.native = true; out["8k"] = true; return out; } } catch (e) {} }
      if (!(window.MediaRecorder && HTMLCanvasElement.prototype.captureStream)) { out["1080p"] = out["4k"] = false; out.why["1080p"] = out.why["4k"] = "This browser can't record video. Original quality still works."; out.why["8k"] = out.why["4k"]; return out; }
      if (window.VideoEncoder && VideoEncoder.isConfigSupported) {
        const t = async (w, h, codecs) => { for (const codec of codecs) { try { const r = await VideoEncoder.isConfigSupported({ codec, width: w, height: h, bitrate: 30e6, framerate: 30 }); if (r && r.supported) return true; } catch (e) {} } return false; };
        out["4k"] = await t(3840, 2160, ["avc1.640033", "vp09.00.51.08", "av01.0.12M.08"]);
        out["8k"] = await t(7680, 4320, ["avc1.64003C", "vp09.00.61.08", "av01.0.16M.08"]);
      }
      if (!out["4k"]) out.why["4k"] = "This device can't encode 4K video.";
      if (!out["8k"]) out.why["8k"] = D() ? "8K needs ffmpeg on this computer (brew install ffmpeg / winget install Gyan.FFmpeg)." : "This device can't encode 8K video. The MmannXdream desktop app with ffmpeg can.";
      return out;
    })());
  }

  // ---------- convert one video on this device (canvas + recorder, real time) ----------
  const MP4 = ["video/mp4;codecs=avc1.640033,mp4a.40.2", "video/mp4;codecs=avc1,mp4a.40.2", "video/mp4"], WEBM = ["video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"];
  async function convertHere(item, short, task, onProg, signal) {
    const url = URL.createObjectURL(item.blob);
    const v = document.createElement("video"); v.playsInline = true; v.preload = "auto"; v.src = url; v.style.cssText = "position:fixed;left:-9999px;top:0;width:2px;height:2px"; document.body.append(v);
    const AC = window.AudioContext || window.webkitAudioContext; const ac = new AC(); const dest = ac.createMediaStreamDestination(); ac.createMediaElementSource(v).connect(dest);
    try {
      await new Promise((ok, no) => { v.onloadeddata = ok; v.onerror = () => no(new Error("This video file can't be read here. Make it again, or pick Original quality.")); setTimeout(() => no(new Error("The video took too long to open.")), 20000); });
      const d = dims(v.videoWidth || item.w, v.videoHeight || item.h, short);
      const c = document.createElement("canvas"); c.width = d.w; c.height = d.h; const g = c.getContext("2d"); if (!g) throw new Error(`This device can't hold a ${d.w}×${d.h} picture. Pick a lower resolution.`);
      g.imageSmoothingEnabled = true; g.imageSmoothingQuality = "high";
      const want = String(item.blob.type || item.mime || ""); const list = /webm/.test(want) ? WEBM.concat(MP4) : MP4.concat(WEBM); const mime = list.find((m) => MediaRecorder.isTypeSupported(m)) || "";
      let rec; try { rec = new MediaRecorder(new MediaStream([...c.captureStream(30).getVideoTracks(), ...dest.stream.getAudioTracks()]), { mimeType: mime || undefined, videoBitsPerSecond: Math.min(80e6, Math.max(5e6, d.w * d.h * 4)), audioBitsPerSecond: 160000 }); }
      catch (e) { throw new Error(`This device can't encode ${d.w}×${d.h} video. Pick a lower resolution.`); }
      const chunks = []; let recErr = null; rec.ondataavailable = (e) => e.data.size && chunks.push(e.data); rec.onerror = (e) => (recErr = e.error || new Error("encoder error"));
      const stopped = new Promise((r) => (rec.onstop = r));
      const draw = () => g.drawImage(v, 0, 0, d.w, d.h);
      const dur = isFinite(v.duration) && v.duration > 0 ? v.duration : item.seconds || 1;   // recordings from this app often have no duration in the file
      draw(); rec.start(1000); await ac.resume(); await v.play();
      const offPause = window.MXTasks && task ? MXTasks.bindPause(task, { rec, ac, vids: () => [v] }) : () => {};
      await new Promise((ok, no) => { let stopL = null; const fin = (f) => { if (stopL) stopL(); f(); };
        const tick = () => { if (signal && signal.aborted) return fin(() => no(abortErr())); if (recErr) return fin(() => no(new Error(`The encoder stopped at ${d.w}×${d.h}. Pick a lower resolution.`)));
          draw(); if (task && task.paused) return; onProg && onProg(Math.min(1, v.currentTime / dur)); if (v.ended || v.currentTime >= dur - 0.05) return fin(ok); };
        stopL = window.MXTasks ? MXTasks.frameLoop(tick) : (() => { let on = true; const f = () => { if (!on) return; tick(); requestAnimationFrame(f); }; f(); return () => { on = false; }; })(); })
        .finally(() => { offPause(); v.pause(); if (rec.state !== "inactive") rec.stop(); });
      await stopped; const type = (mime || "video/webm").split(";")[0]; const blob = new Blob(chunks, { type });
      if (!blob.size) throw new Error("Nothing was recorded. Pick a lower resolution, or try again.");
      return { blob, w: d.w, h: d.h, ext: type.includes("mp4") ? "mp4" : "webm" };
    } finally { v.removeAttribute("src"); try { v.load(); } catch (e) {} v.remove(); try { ac.close(); } catch (e) {} setTimeout(() => URL.revokeObjectURL(url), 1000); }
  }

  // ---------- ZIP (stored, no compression: videos are already compressed; ZIP64 for files or archives over 4 GB) ----------
  const CRC_T = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  async function crc32(blob, onBytes, signal) {
    let c = 0xffffffff; const r = blob.stream().getReader();
    for (;;) { if (signal && signal.aborted) { try { r.cancel(); } catch (e) {} throw abortErr(); }
      const { done, value } = await r.read(); if (done) break;
      for (let i = 0; i < value.length; i++) c = CRC_T[(c ^ value[i]) & 255] ^ (c >>> 8);
      onBytes && onBytes(value.length); }
    return (c ^ 0xffffffff) >>> 0;
  }
  const u64 = (dv, p, n) => { dv.setUint32(p, n % 4294967296, true); dv.setUint32(p + 4, Math.floor(n / 4294967296), true); };
  async function zip(files, onProg, signal) {
    const enc = new TextEncoder(); const parts = []; const cd = []; let off = 0; const total = files.reduce((a, f) => a + f.blob.size, 0) || 1; let seen = 0;
    const now = new Date(); const tm = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1), dt = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
    const M = 0xffffffff;
    for (const f of files) {
      const name = enc.encode(f.name); const size = f.blob.size;
      const crc = await crc32(f.blob, (n) => { seen += n; onProg && onProg(seen / total); }, signal);
      const big = size >= M; const lx = big ? 20 : 0;
      const lh = new DataView(new ArrayBuffer(30 + name.length + lx));
      lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, big ? 45 : 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(8, 0, true); lh.setUint16(10, tm, true); lh.setUint16(12, dt, true);
      lh.setUint32(14, crc, true); lh.setUint32(18, big ? M : size, true); lh.setUint32(22, big ? M : size, true); lh.setUint16(26, name.length, true); lh.setUint16(28, lx, true);
      new Uint8Array(lh.buffer).set(name, 30);
      if (big) { const p = 30 + name.length; lh.setUint16(p, 1, true); lh.setUint16(p + 2, 16, true); u64(lh, p + 4, size); u64(lh, p + 12, size); }
      parts.push(lh.buffer, f.blob); cd.push({ name, crc, size, off }); off += lh.byteLength + size;
    }
    const cdStart = off; let cdSize = 0;
    for (const e of cd) {
      const n64 = e.size >= M || e.off >= M; const x = n64 ? 28 : 0;
      const h = new DataView(new ArrayBuffer(46 + e.name.length + x));
      h.setUint32(0, 0x02014b50, true); h.setUint16(4, (3 << 8) | 45, true); h.setUint16(6, n64 ? 45 : 20, true); h.setUint16(8, 0x0800, true); h.setUint16(10, 0, true); h.setUint16(12, tm, true); h.setUint16(14, dt, true);
      h.setUint32(16, e.crc, true); h.setUint32(20, n64 ? M : e.size, true); h.setUint32(24, n64 ? M : e.size, true); h.setUint16(28, e.name.length, true); h.setUint16(30, x, true);
      h.setUint16(32, 0, true); h.setUint16(34, 0, true); h.setUint16(36, 0, true); h.setUint32(38, 0o100644 * 65536, true); h.setUint32(42, n64 ? M : e.off, true);
      new Uint8Array(h.buffer).set(e.name, 46);
      if (n64) { const p = 46 + e.name.length; h.setUint16(p, 1, true); h.setUint16(p + 2, 24, true); u64(h, p + 4, e.size); u64(h, p + 12, e.size); u64(h, p + 20, e.off); }
      parts.push(h.buffer); cdSize += h.byteLength;
    }
    const big = cd.length >= 0xffff || cdStart >= M || cdSize >= M;
    if (big) {
      const z = new DataView(new ArrayBuffer(56)); z.setUint32(0, 0x06064b50, true); u64(z, 4, 44); z.setUint16(12, 45, true); z.setUint16(14, 45, true); z.setUint32(16, 0, true); z.setUint32(20, 0, true);
      u64(z, 24, cd.length); u64(z, 32, cd.length); u64(z, 40, cdSize); u64(z, 48, cdStart);
      const l = new DataView(new ArrayBuffer(20)); l.setUint32(0, 0x07064b50, true); l.setUint32(4, 0, true); u64(l, 8, cdStart + cdSize); l.setUint32(16, 1, true); parts.push(z.buffer, l.buffer);
    }
    const e = new DataView(new ArrayBuffer(22)); e.setUint32(0, 0x06054b50, true); e.setUint16(8, Math.min(cd.length, 0xffff), true); e.setUint16(10, Math.min(cd.length, 0xffff), true);
    e.setUint32(12, big ? M : cdSize, true); e.setUint32(16, big ? M : cdStart, true); parts.push(e.buffer);
    onProg && onProg(1);
    return new Blob(parts, { type: "application/zip" });
  }

  // ---------- desktop: native job with the computer's ffmpeg ----------
  const native = {
    async put(id, name, blob, signal, onProg) {   // copy the video into the job's private temp folder, 8 MB at a time
      const CH = 8 * 1024 * 1024; for (let o = 0; o < blob.size || o === 0; o += CH) { if (signal && signal.aborted) throw abortErr();
        const buf = new Uint8Array(await blob.slice(o, o + CH).arrayBuffer()); await D().expPut(id, name, buf, o > 0); onProg && onProg(Math.min(1, (o + CH) / blob.size)); if (!blob.size) break; }
    },
    convert: (id, inName, outName, short, seconds, onProg) => { const off = D().onExpProgress((jid, n, f) => { if (jid === id && n === outName) onProg && onProg(f); }); return D().expConvert(id, inName, outName, short, seconds).finally(off); },
  };

  window.MXExport = { TARGETS, dims, caps, convertHere, zip, crc32, native };
})();
