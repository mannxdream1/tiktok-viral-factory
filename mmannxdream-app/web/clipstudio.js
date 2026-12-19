// MXClip: auto-clipping inside the app. Ported from the tiktok-video-factory clipper:
// content-type lengths, hook-first starts, payoff ends, no overlaps. Everything runs on this device; the video is never uploaded.
//   findMoments(): with a transcript (.srt/.vtt) it scores speech; without one it scores loudness and energy.
//   render(): cuts one clip to 9:16 / 1:1 / 16:9 with the hook title and captions burned in (real-time recording).
(function () {
  const TYPES = { auto: [25, 35], minute: [50, 60], funny: [10, 25], quote: [15, 30], podcast: [30, 60], educational: [20, 45], story: [30, 60], promo: [15, 30], kids: [15, 40], trend: [7, 20] };
  const HOOK_WORDS = /\b(secret|never|mistake|why|how|truth|actually|stop|best|worst|nobody|crazy|insane|biggest|problem|lesson|learned|wrong|real|shocking|finally|imagine|wait|listen|important|kabhi|sach|galti|kyun|kaise|raaz)\b/i;
  const fmt = (s) => { s = Math.max(0, s); const m = Math.floor(s / 60), x = s - m * 60; return (m >= 60 ? Math.floor(m / 60) + ":" + String(m % 60).padStart(2, "0") : m) + ":" + x.toFixed(1).padStart(4, "0"); };
  const parseTime = (t) => { const p = String(t).trim().split(":").map(Number); if (p.some(isNaN)) return NaN; return p.reduce((a, v) => a * 60 + v, 0); };

  function parseCues(text) {
    const out = []; const re = /(\d{1,2}:)?(\d{1,2}):(\d{2})[.,](\d{1,3})\s*-->\s*(\d{1,2}:)?(\d{1,2}):(\d{2})[.,](\d{1,3})[^\n]*\n([\s\S]*?)(?=\n\s*\n|\n?$)/g; let m;
    const sec = (h, mi, s, ms) => (parseInt(h || "0") * 3600) + parseInt(mi) * 60 + parseInt(s) + parseInt(ms.padEnd(3, "0")) / 1000;
    const src = String(text).replace(/\r/g, "") + "\n\n";
    let last = "";
    while ((m = re.exec(src))) {
      const start = sec(m[1] && m[1].slice(0, -1), m[2], m[3], m[4]), end = sec(m[5] && m[5].slice(0, -1), m[6], m[7], m[8]);
      if (end - start < 0.05) continue;                       // YouTube auto-captions add 10 ms "refresh" cues
      // YouTube auto-captions repeat the previous line above the new one: keep only new lines
      const lines = m[9].split("\n").map((l) => l.replace(/<[^>]+>/g, "").trim()).filter(Boolean).filter((l) => l !== last);
      if (!lines.length) continue; last = lines[lines.length - 1];
      out.push({ start, end, text: lines.join(" ") });
    }
    return out;
  }

  function probe(file) {
    return new Promise((ok, no) => { const v = document.createElement("video"); v.preload = "metadata"; v.muted = true; const u = URL.createObjectURL(file);
      v.onloadedmetadata = () => { const d = v.duration, w = v.videoWidth, h = v.videoHeight; URL.revokeObjectURL(u); isFinite(d) ? ok({ duration: d, width: w, height: h }) : no(new Error("Couldn't read the video's length.")); };
      v.onerror = () => { URL.revokeObjectURL(u); no(new Error("This video format can't be played here. Try MP4 (H.264) or WebM.")); }; v.src = u; });
  }

  // Loudness every 0.5 s. Decodes the audio at 3 kHz to keep memory low (about 25 MB per hour).
  async function loudness(file, onProgress) {
    if (file.size > 1.5e9) throw new Error("Video is over 1.5 GB; add a transcript (.srt) so moments can be found without decoding the audio.");
    onProgress && onProgress("Reading the video…", 0.05);
    const buf = await file.arrayBuffer();
    onProgress && onProgress("Listening to the audio…", 0.3);
    const ctx = new (window.OfflineAudioContext || window.webkitOfflineAudioContext)(1, 1, 3000);
    const audio = await new Promise((ok, no) => { const p = ctx.decodeAudioData(buf, ok, no); if (p && p.then) p.then(ok, no); });
    const ch = audio.getChannelData(0), rate = audio.sampleRate, step = Math.round(rate / 2), out = new Float32Array(Math.ceil(ch.length / step));
    for (let i = 0; i < out.length; i++) { let s = 0; const a = i * step, b = Math.min(ch.length, a + step); for (let j = a; j < b; j++) s += ch[j] * ch[j]; out[i] = Math.sqrt(s / Math.max(1, b - a)); }
    onProgress && onProgress("Scoring moments…", 0.8);
    return out; // index i = time i*0.5 s
  }

  // Pick `count` non-overlapping windows between min and max seconds, best first.
  function pick(duration, count, min, max, scoreFn, snapStart, snapEnd) {
    const lens = [...new Set([min, Math.round((min + max) / 2), max].map((x) => Math.min(x, duration)))];
    const cands = [];
    for (let t = 0; t + min <= duration; t += 1) for (const d of lens) if (t + d <= duration + 0.01) cands.push({ start: t, end: t + d, score: scoreFn(t, t + d) });
    cands.sort((a, b) => b.score - a.score);
    const chosen = [];
    for (const c of cands) {
      if (chosen.length >= count) break;
      let s = snapStart ? snapStart(c.start) : c.start, e = snapEnd ? snapEnd(c.end, s) : c.end;
      if (e - s < min) e = Math.min(duration, s + min); if (e - s > max) e = s + max;
      if (chosen.some((k) => s < k.end + 1 && e > k.start - 1)) continue;
      chosen.push({ start: Math.round(s * 10) / 10, end: Math.round(e * 10) / 10, score: c.score });
    }
    // Best-first can leave gaps too short for another clip. If that cost us clips and the video is long enough,
    // split it into `count` equal sections and take the best window inside each one.
    if (chosen.length < count && duration / count >= min) {
      const slot = duration / count, alt = [];
      for (let k = 0; k < count; k++) {
        const a = k * slot, b = (k + 1) * slot; let best = null;
        for (let t = a; t + min <= b + 0.01; t += 1) for (const d of lens) { if (t + d > b + 0.01) continue; const sc = scoreFn(t, t + d); if (!best || sc > best.score) best = { start: t, end: t + d, score: sc }; }
        if (!best) continue;
        let s = snapStart ? snapStart(best.start) : best.start; if (s < a) s = best.start;
        let e = snapEnd ? snapEnd(best.end, s) : best.end; if (e - s < min) e = s + min; if (e - s > max) e = s + max;
        if (e > b + 0.01) { e = best.end; s = best.start; }
        alt.push({ start: Math.round(s * 10) / 10, end: Math.round(e * 10) / 10, score: best.score });
      }
      if (alt.length > chosen.length) return alt.sort((x, y) => y.score - x.score);
    }
    return chosen;
  }

  async function findMoments(file, o, onProgress) {
    const { duration } = await probe(file);
    const min = Math.max(3, +o.min || 25), max = Math.max(min, +o.max || 35), count = Math.max(1, Math.min(100, +o.count || 10));
    if (duration < min) throw new Error(`The video is ${Math.round(duration)} s long, shorter than the minimum clip length (${min} s).`);
    const cues = o.cues || [];
    let picks, method;
    if (cues.length >= 5) {
      method = "transcript";
      const words = (c) => c.text.split(/\s+/).length;
      const scoreFn = (a, b) => { let w = 0, hooks = 0, q = 0, first = null; for (const c of cues) { if (c.end <= a || c.start >= b) continue; w += words(c); if (HOOK_WORDS.test(c.text)) hooks++; if (/[?!]/.test(c.text)) q++; if (first === null) first = c; }
        const wps = w / (b - a); const hookStart = first && HOOK_WORDS.test(first.text) ? 1.5 : 0; return wps + hooks * 0.6 + q * 0.3 + hookStart; };
      const snapStart = (t) => { const c = cues.find((c) => c.end > t); return c ? Math.max(0, c.start) : t; };
      const snapEnd = (t, s) => { let best = t; for (const c of cues) if (c.end >= s + min && c.end <= s + max && Math.abs(c.end - t) < Math.abs(best - t) + 0.01) best = c.end; return best; };
      picks = pick(duration, count, min, max, scoreFn, snapStart, snapEnd);
      for (const p of picks) { const c = cues.find((c) => c.end > p.start + 0.05); const t = c ? c.text : ""; p.title = t.split(/\s+/).slice(0, 8).join(" "); p.hook = t.split(/\s+/).slice(0, 7).join(" "); }
    } else {
      method = "audio";
      const L = await loudness(file, onProgress); const n = L.length;
      const pre = new Float64Array(n + 1); for (let i = 0; i < n; i++) pre[i + 1] = pre[i] + L[i];
      const mean = pre[n] / Math.max(1, n); let v = 0; for (let i = 0; i < n; i++) v += (L[i] - mean) ** 2; const sd = Math.sqrt(v / Math.max(1, n)) || 1e-6;
      const quiet = mean - 0.6 * sd;
      const scoreFn = (a, b) => { const i = Math.floor(a * 2), j = Math.min(n, Math.ceil(b * 2)); if (j <= i) return -9;
        const avg = (pre[j] - pre[i]) / (j - i); let peak = 0, silent = 0, rise = 0; for (let k = i; k < j; k++) { peak = Math.max(peak, L[k]); if (L[k] < quiet) silent++; if (k > i && L[k] - L[k - 1] > sd) rise++; }
        const opening = (pre[Math.min(j, i + 6)] - pre[i]) / Math.max(1, Math.min(j, i + 6) - i);
        return (avg - mean) / sd + 0.5 * (peak - mean) / sd + 0.4 * (opening - mean) / sd + 0.15 * rise - 2 * (silent / (j - i)); };
      const near = (t, back, fwd) => { let best = t, bv = Infinity; for (let x = Math.max(0, t - back); x <= t + fwd; x += 0.5) { const k = Math.floor(x * 2); if (k >= 0 && k < n && L[k] < bv) { bv = L[k]; best = x; } } return best; };
      picks = pick(duration, count, min, max, scoreFn, (t) => near(t, 1.5, 0.5), (t, s) => Math.min(s + max, Math.max(s + min, near(t, 2, 2))));
      for (const p of picks) { p.title = `Moment at ${fmt(p.start).replace(/\.\d$/, "")}`; p.hook = ""; }
    }
    onProgress && onProgress("Done", 1);
    const top = picks.length ? picks[0].score : 1;
    picks.forEach((p, i) => { p.rank = i + 1; p.score = Math.max(0.05, Math.min(0.99, p.score / (top || 1))); });
    return { duration, method, clips: picks.sort((a, b) => a.start - b.start) };
  }

  // For the AI route: transcript text and instructions; the answer is {"clips":[{start,end,title,hook_text,content_type}]}.
  function aiRequest(cues, o) {
    const tr = cues.map((c) => `[${c.start.toFixed(1)}-${c.end.toFixed(1)}] ${c.text}`).join("\n").slice(0, 150000);
    const sys = `You are a senior short-form editor. From the timestamped transcript, pick ${o.count} self-contained viral moments, each between ${o.min} and ${o.max} seconds.
- start = the most interesting line itself (no greetings or setup). end = right after the payoff, never mid-thought.
- No overlapping clips. Skip ads, sponsor reads, dead air and anything that needs earlier context.
- hook_text: max 7 words, in the transcript's language, creates curiosity without lying.
Answer with ONE json code block: {"clips":[{"start":0.0,"end":0.0,"title":"","hook_text":"","content_type":"${o.ctype || "general"}","score":0.0}]}`;
    return { sys, text: "Transcript:\n" + tr };
  }
  function parseAi(text, duration, o) {
    const m = String(text).match(/```(?:json)?\s*([\s\S]*?)```/); const raw = m ? m[1] : (String(text).match(/\{[\s\S]*\}/) || [])[0];
    const j = JSON.parse(raw); const out = [];
    for (const c of j.clips || []) { let s = +c.start, e = +c.end; if (!(s >= 0 && e > s && e <= duration + 1)) continue; if (e - s > o.max * 1.2) e = s + o.max; if (out.some((k) => s < k.end && e > k.start)) continue;
      out.push({ start: Math.round(s * 10) / 10, end: Math.round(Math.min(e, duration) * 10) / 10, title: String(c.title || "").slice(0, 80), hook: String(c.hook_text || "").slice(0, 60), score: +c.score || 0.5 }); }
    if (!out.length) throw new Error("The AI didn't return usable clip times.");
    return out.slice(0, o.count).sort((a, b) => a.start - b.start).map((c, i) => ({ ...c, rank: i + 1 }));
  }

  function bestMime() {
    const list = ["video/mp4;codecs=avc1.640028,mp4a.40.2", "video/mp4;codecs=avc1.4D401F,mp4a.40.2", "video/mp4;codecs=avc1.42E01F,mp4a.40.2", "video/mp4;codecs=avc1,mp4a.40.2", "video/mp4;codecs=avc1,opus", "video/mp4", "video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"];
    if (!window.MediaRecorder) return null; return list.find((t) => MediaRecorder.isTypeSupported(t)) || "";
  }
  const canRender = () => !!(window.MediaRecorder && HTMLCanvasElement.prototype.captureStream && (window.AudioContext || window.webkitAudioContext));

  function wrap(ctx, text, maxW) { const words = text.split(/\s+/); const lines = []; let cur = "";
    for (const w of words) { const t = cur ? cur + " " + w : w; if (ctx.measureText(t).width > maxW && cur) { lines.push(cur); cur = w; } else cur = t; } if (cur) lines.push(cur); return lines; }

  // Render one clip. Plays in real time (a 30 s clip takes about 30 s). Returns {blob, mime, ext}.
  // ---------- smart 9:16 framing: find camera cuts, then the main face (or, without a face detector, skin + motion) per shot ----------
  const STOPW = new Set("a an the and or but so of to in on at for with is are was were be it this that you your i me my we our they he she his her as by from just really very what how why like looks look".split(" "));
  async function analyzeShots(file, start, end, onProgress) {
    const v = document.createElement("video"); v.muted = true; v.playsInline = true; v.preload = "auto"; const url = URL.createObjectURL(file); v.src = url;
    const shots = [];
    try {
      await new Promise((ok, no) => { v.onloadeddata = ok; v.onerror = () => no(new Error("Couldn't read the video.")); setTimeout(() => no(new Error("timeout")), 15000); });
      const vw = v.videoWidth, vh = v.videoHeight; if (!vw || vw / vh <= 0.75) return [{ a: start, b: end, x: 0.5 }];   // already vertical
      const cw = 192, ch = Math.round(cw * vh / vw); const c = document.createElement("canvas"); c.width = cw; c.height = ch; const g = c.getContext("2d", { willReadFrequently: true });
      const fd = window.FaceDetector ? (() => { try { return new FaceDetector({ fastMode: true, maxDetectedFaces: 4 }); } catch (e) { return null; } })() : null;
      const fps = 2.5, n = Math.max(2, Math.ceil((end - start) * fps)); let prev = null, cur = null, prevPix = null;
      for (let i = 0; i < n; i++) {
        const t = start + i / fps; v.currentTime = Math.min(end - 0.05, t); await new Promise((ok) => { v.onseeked = ok; setTimeout(ok, 1500); });
        g.drawImage(v, 0, 0, cw, ch); const px = g.getImageData(0, 0, cw, ch).data;
        // tiny luma grid to spot camera cuts
        const grid = new Float32Array(32 * 18); for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) { const k = (y * cw + x) * 4; grid[Math.floor(y * 18 / ch) * 32 + Math.floor(x * 32 / cw)] += (px[k] * 0.3 + px[k + 1] * 0.59 + px[k + 2] * 0.11); }
        const cell = (cw * ch) / (32 * 18); for (let j = 0; j < grid.length; j++) grid[j] /= cell;
        let diff = 0; if (prev) { for (let j = 0; j < grid.length; j++) diff += Math.abs(grid[j] - prev[j]); diff /= grid.length; }
        if (!cur || diff > 14) { cur = { a: t, b: t, xs: [], mot: [] }; shots.push(cur); }
        cur.b = Math.min(end, t + 1 / fps); prev = grid;
        let x = null;
        if (fd) { try { const faces = await fd.detect(c); if (faces.length) { const f = faces.reduce((p, q) => (q.boundingBox.width * q.boundingBox.height > p.boundingBox.width * p.boundingBox.height ? q : p)); x = (f.boundingBox.x + f.boundingBox.width / 2) / cw; } } catch (e) {} }
        if (x == null) {   // skin-tone mass (people) weighted toward the upper two thirds, plus motion
          let sw = 0, sx = 0, mw = 0, mx = 0;
          for (let y = 0; y < ch * 0.75; y++) for (let xx = 0; xx < cw; xx++) { const k = (y * cw + xx) * 4, r = px[k], gg = px[k + 1], b = px[k + 2];
            const cb = 128 - 0.169 * r - 0.331 * gg + 0.5 * b, cr = 128 + 0.5 * r - 0.419 * gg - 0.081 * b;
            if (cr > 135 && cr < 175 && cb > 80 && cb < 130 && r > 60) { sw++; sx += xx; }
            if (prevPix) { const d = Math.abs(r - prevPix[k]) + Math.abs(gg - prevPix[k + 1]) + Math.abs(b - prevPix[k + 2]); if (d > 60) { mw += d; mx += xx * d; } } }
          if (sw > cw * ch * 0.004) x = sx / sw / cw; else if (mw > 0) cur.mot.push(mx / mw / cw);
        }
        if (x != null) cur.xs.push(x);
        prevPix = px; onProgress && onProgress(i / n);
      }
      const med = (a) => { const s2 = a.slice().sort((p, q) => p - q); return s2[Math.floor(s2.length / 2)]; };
      const out = shots.map((s2) => ({ a: s2.a, b: s2.b, x: s2.xs.length ? med(s2.xs) : s2.mot.length ? med(s2.mot) : 0.5, faces: s2.xs.length }));
      const merged = []; for (const s2 of out) { if (merged.length && s2.b - s2.a < 0.6) merged[merged.length - 1].b = s2.b; else merged.push(s2); }
      if (merged.length) { merged[0].a = start; merged[merged.length - 1].b = end; }
      return merged.length ? merged : [{ a: start, b: end, x: 0.5 }];
    } finally { v.removeAttribute("src"); try { v.load(); } catch (e) {} setTimeout(() => URL.revokeObjectURL(url), 500); }
  }
  // the two strongest words of a title (or *marked* words) get the accent colour
  function titleParts(text) {
    if (/\*[^*]+\*/.test(text)) return text.split(/(\*[^*]+\*)/).filter(Boolean).map((p) => ({ t: p.replace(/\*/g, ""), hi: /^\*.*\*$/.test(p) }));
    const ws = text.split(/\s+/); const key = ws.map((w) => w.replace(/[^\w'-]/g, "").toLowerCase()).filter((w) => w.length > 3 && !STOPW.has(w)).sort((a, b) => b.length - a.length).slice(0, 2);
    return ws.map((w, i) => ({ t: (i ? " " : "") + w, hi: key.includes(w.replace(/[^\w'-]/g, "").toLowerCase()) }));
  }
  function drawRich(g, parts, cx, y, maxW, size, u, hiColor) {
    // wraps word parts over lines, centred; returns the y after the last line
    const lines = [[]]; let lw = 0; g.font = `800 ${size}px system-ui, sans-serif`;
    for (const p of parts) for (const w of p.t.split(/(?=\s)/)) { const ww = g.measureText(w).width; if (lw + ww > maxW && lines[lines.length - 1].length) { lines.push([]); lw = 0; } lines[lines.length - 1].push({ t: lines[lines.length - 1].length ? w : w.trimStart(), hi: p.hi }); lw += ww; }
    lines.forEach((L, i) => { const tw = L.reduce((a, p) => a + g.measureText(p.t).width, 0); let x = cx - tw / 2; const yy = y + i * size * 1.15;
      for (const p of L) { g.textAlign = "left"; g.lineWidth = size * 0.16; g.strokeStyle = "#000"; g.strokeText(p.t, x, yy); g.fillStyle = p.hi ? hiColor : "#fff"; g.fillText(p.t, x, yy); x += g.measureText(p.t).width; } });
    g.textAlign = "center"; return y + lines.length * size * 1.15;
  }
  const emojiOf = (text) => (window.MXAnim && MXAnim.emojiFor ? MXAnim.emojiFor(text) : null);

  async function render(file, clip, o, onProgress, signal) {
    if (!canRender()) throw new Error("This browser can't record video. Use Chrome, Edge or the MmannXdream app.");
    const [aw, ah] = (o.aspect || "9:16").split(":").map(Number); const short = { "720p": 720, "1080p": 1080, "4K": 1080 }[o.res] || 1080;
    const W = aw <= ah ? short : Math.round(short * aw / ah), H = aw <= ah ? Math.round(short * ah / aw) : short;
    const c = document.createElement("canvas"); c.width = W; c.height = H; const g = c.getContext("2d");
    const v = document.createElement("video"); v.playsInline = true; v.preload = "auto"; const url = URL.createObjectURL(file); v.src = url;
    v.style.cssText = "position:fixed;left:-9999px;width:2px;height:2px"; document.body.append(v);
    const AC = window.AudioContext || window.webkitAudioContext; const ac = new AC(); const src = ac.createMediaElementSource(v); const dest = ac.createMediaStreamDestination(); src.connect(dest);
    const cleanup = () => { try { v.pause(); } catch (e) {} v.removeAttribute("src"); try { v.load(); } catch (e) {} v.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000); try { ac.close(); } catch (e) {} };
    try {
      await new Promise((ok, no) => { v.onloadeddata = ok; v.onerror = () => no(new Error("Couldn't play this video.")); });
      v.currentTime = clip.start; await new Promise((ok) => (v.onseeked = ok));
      const stream = new MediaStream([...c.captureStream(30).getVideoTracks(), ...dest.stream.getAudioTracks()]);
      const mime = bestMime(); const rec = new MediaRecorder(stream, { mimeType: mime || undefined, videoBitsPerSecond: short >= 1080 ? 6e6 : 3.5e6, audioBitsPerSecond: 128000 });
      const chunks = []; rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      const done = new Promise((ok) => (rec.onstop = ok));
      const cues = (o.cues || []).filter((q) => q.end > clip.start && q.start < clip.end);
      const hook = (clip.hook || "").trim(); const st = o.style || {}; const framing = st.framing || o.framing || "smart";
      const fit = framing === "fit", movie = framing === "movie"; const capStyle = st.caption || (movie ? "cinema" : "yellow"); const dur = clip.end - clip.start;
      const fixedX = { crop: 0.5, center: 0.5, left: 0, right: 1 }[framing];
      const shots = framing === "smart" ? (o.shots || await analyzeShots(file, clip.start, clip.end)) : null;
      const shotX = (t) => { if (!shots) return fixedX == null ? 0.5 : fixedX; const s2 = shots.find((q) => t >= q.a && t < q.b) || shots[shots.length - 1]; return s2.x; };
      const tparts = hook ? titleParts(hook) : null; let lastEmoji = null, emojiAt = -9, emojiShown = null;
      const draw = () => {
        const vw = v.videoWidth || W, vh = v.videoHeight || H; g.fillStyle = "#000"; g.fillRect(0, 0, W, H);
        const t = v.currentTime, k = Math.max(0, Math.min(1, (t - clip.start) / dur)); const u = W / 1080;
        const z = st.zoom ? 1 + 0.07 * k : 1;                                   // slow push-in over the clip
        let band = null;
        if (movie) { const sf = W / vw; const ph = vh * sf; const y0 = (H - ph) / 2; g.drawImage(v, 0, y0, W, ph); band = { top: y0, bot: y0 + ph }; }
        else if (fit) { const sb = Math.max(W / vw, H / vh); g.save(); g.filter = "blur(28px) brightness(0.55)"; g.drawImage(v, (W - vw * sb) / 2, (H - vh * sb) / 2, vw * sb, vh * sb); g.restore();
          const sf = Math.min(W / vw, H / vh) * z; g.drawImage(v, (W - vw * sf) / 2, (H - vh * sf) / 2, vw * sf, vh * sf); }
        else { const s = Math.max(W / vw, H / vh) * z; const sw = W / s, sh = H / s; const cxs = shotX(t) * vw; const sx = Math.max(0, Math.min(vw - sw, cxs - sw / 2)); const sy = Math.max(0, (vh - sh) / 2);
          g.drawImage(v, sx, sy, sw, sh, 0, 0, W, H); }
        if (movie && tparts) { const size = Math.round(70 * u); drawRich(g, tparts, W / 2, Math.max(size * 1.2, band.top - size * 2.4 - 20 * u), W * 0.9, size, u, "#ffd84d"); }
        else if (hook && t - clip.start < 3.2) { g.font = `800 ${Math.round(78 * u)}px system-ui, sans-serif`; g.textAlign = "center"; g.lineJoin = "round"; const lines = wrap(g, hook.toUpperCase(), W * 0.86);
          lines.forEach((l, i) => { const y = H * 0.16 + i * 92 * u; g.lineWidth = 14 * u; g.strokeStyle = "#000"; g.strokeText(l, W / 2, y); g.fillStyle = "#fff"; g.fillText(l, W / 2, y); }); }
        if (o.captions !== false) { const q = cues.find((q) => t >= q.start && t < q.end); if (q) {
          const cy = movie ? band.bot + 90 * u : H * 0.76; const csz = capStyle === "cinema" ? 50 : 62;
          // colour emoji above (or, in movie layout, below) the caption, popping in when the line starts
          if (st.emoji) { const e = q === emojiShown ? lastEmoji : emojiOf(q.text); if (q !== emojiShown) { emojiShown = q; if (e && e !== lastEmoji) { lastEmoji = e; emojiAt = t; } else if (!e) lastEmoji = null; }
            if (lastEmoji && t - emojiAt < (q.end - q.start) + 0.1) { const pop = Math.min(1, (t - emojiAt) / 0.18); const es = Math.round(120 * u * (0.6 + 0.4 * pop)); g.save(); g.globalAlpha = pop; g.font = `${es}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`; g.textAlign = "center"; g.textBaseline = "middle";
              g.fillText(lastEmoji, W / 2, movie ? cy + 150 * u : cy - 170 * u); g.restore(); } }
          if (capStyle === "pop") {   // word by word: the spoken word grows and turns yellow (word times spread over the line)
            const ws = q.text.split(/\s+/).filter(Boolean); const wi = Math.min(ws.length - 1, Math.floor((t - q.start) / Math.max(0.01, q.end - q.start) * ws.length));
            const parts = ws.map((w, i) => ({ t: (i ? " " : "") + w.toUpperCase(), hi: i === wi })); drawRich(g, parts, W / 2, cy, W * 0.84, Math.round(68 * u), u, "#ffe14d");
          } else {
          g.font = `${capStyle === "cinema" ? 500 : 800} ${Math.round(csz * u)}px system-ui, sans-serif`; g.textAlign = "center"; g.lineJoin = "round"; const lines = wrap(g, q.text, W * 0.84).slice(-2);
          lines.forEach((l, i) => { const y = cy + i * (csz + 14) * u;
            if (capStyle === "neon") { g.save(); g.shadowColor = "#3fe0ff"; g.shadowBlur = 26 * u; g.lineWidth = 6 * u; g.strokeStyle = "#3fe0ff"; g.strokeText(l, W / 2, y); g.restore(); g.fillStyle = "#fff"; g.fillText(l, W / 2, y); return; }
            if (capStyle === "cinema") { g.lineWidth = 6 * u; g.strokeStyle = "rgba(0,0,0,.85)"; g.strokeText(l, W / 2, y); g.fillStyle = "#fff"; g.fillText(l, W / 2, y); return; }
            if (capStyle === "box") { const w = g.measureText(l).width + 40 * u; g.fillStyle = "rgba(0,0,0,.62)"; g.beginPath(); (g.roundRect ? g.roundRect(W / 2 - w / 2, y - 58 * u, w, 74 * u, 14 * u) : g.rect(W / 2 - w / 2, y - 58 * u, w, 74 * u)); g.fill(); g.fillStyle = "#fff"; g.fillText(l, W / 2, y); }
            else { g.lineWidth = 12 * u; g.strokeStyle = "#000"; g.strokeText(l, W / 2, y); g.fillStyle = capStyle === "white" ? "#fff" : "#ffe14d"; g.fillText(l, W / 2, y); } }); } } }
        if (st.bar) { g.fillStyle = "rgba(255,255,255,.18)"; g.fillRect(0, 0, W, 10 * u); const gr = g.createLinearGradient(0, 0, W, 0); gr.addColorStop(0, "#9b6bff"); gr.addColorStop(1, "#3fe0ff"); g.fillStyle = gr; g.fillRect(0, 0, W * k, 10 * u); }
        if (st.fade) { const a = Math.max(0, 1 - (t - clip.start) / 0.45, 1 - (clip.end - t) / 0.45); if (a > 0) { g.fillStyle = `rgba(0,0,0,${Math.min(1, a)})`; g.fillRect(0, 0, W, H); } }
      };
      draw(); rec.start(1000); await ac.resume(); await v.play();
      const offPause = o.task && window.MXTasks ? MXTasks.bindPause(o.task, { rec, ac, vids: () => [v] }) : () => {};   // pause/resume from the task list
      await new Promise((ok, no) => {
        let stopL = null; const fin = (f) => { if (stopL) stopL(); f(); };
        const tick = () => {
          if (signal && signal.aborted) { fin(() => no(new Error("Stopped."))); return; }
          draw(); onProgress && onProgress(Math.min(1, (v.currentTime - clip.start) / (clip.end - clip.start)));
          if (v.currentTime >= clip.end || v.ended) { fin(ok); return; }
        };
        // animation frames plus a worker clock: keeps cutting when the page is covered by another page or minimised
        if (window.MXTasks) stopL = MXTasks.frameLoop(tick);
        else { const loop = () => { if (stopL === 0) return; tick(); v.requestVideoFrameCallback ? v.requestVideoFrameCallback(loop) : requestAnimationFrame(loop); }; stopL = () => { stopL = 0; }; loop(); }
      }).finally(() => { offPause(); v.pause(); if (rec.state !== "inactive") rec.stop(); });
      await done;
      const type = (mime || "video/webm").split(";")[0]; return { blob: new Blob(chunks, { type }), mime: type, ext: type.includes("mp4") ? "mp4" : "webm" };
    } finally { cleanup(); }
  }

  window.MXClip = { TYPES, parseCues, probe, findMoments, aiRequest, parseAi, render, canRender, fmt, parseTime, bestMime, analyzeShots };
})();
