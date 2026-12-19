// MXMake: turns a video script (the team's tvf JSON: segments with on-screen text and narration) into a real video,
// right in the app. Backgrounds are your pictures/clips (slow zoom) or animated backgrounds in the style's palette;
// on-screen text pops in, narration shows as word-by-word captions, a progress bar runs, scenes cross-fade, and a
// generated music bed (with a soft whoosh on each scene) plays under it. Records in real time with MediaRecorder.
// Voiceover and stock footage need the video factory on a computer (tvf faceless --script-file).
(function () {
  const PAL = {
    "Cinematic": ["#0B0F1A", "#1F3A5F", "#C9A227", "#E8E2D0"], "Calm kids bedtime": ["#1B1F3B", "#5B5F97", "#FFC15E", "#F4E9D8"],
    "Cartoon": ["#FF6B6B", "#FFD93D", "#6BCB77", "#4D96FF"], "Anime": ["#14102B", "#7B5CFF", "#3FE0FF", "#F2F0FF"],
    "Documentary": ["#1E1E1E", "#5C5346", "#B08D57", "#EDE6DA"], "Product ad": ["#0E0E10", "#2B2B30", "#00C2A8", "#FF5A5F"],
    "Explainer": ["#0F172A", "#1E3A5F", "#38BDF8", "#FACC15"], "Faceless voiceover": ["#0A0A0A", "#262626", "#E11D48", "#FAFAFA"],
  };
  const MOOD = { "Calm kids bedtime": { bpm: 60, scale: [0, 4, 7, 12, 16], wave: "sine", kick: false, base: 261.6 }, "Cartoon": { bpm: 112, scale: [0, 2, 4, 7, 9], wave: "triangle", kick: true, base: 293.7 },
    "Product ad": { bpm: 112, scale: [0, 3, 7, 10, 12], wave: "triangle", kick: true, base: 220 }, "Anime": { bpm: 120, scale: [0, 3, 7, 10, 14], wave: "sawtooth", kick: true, base: 196 },
    default: { bpm: 84, scale: [0, 3, 7, 10, 12], wave: "sine", kick: false, base: 220 } };
  const canRecord = () => !!(window.MediaRecorder && HTMLCanvasElement.prototype.captureStream && (window.AudioContext || window.webkitAudioContext));
  const mime = () => { if (!window.MediaRecorder) return ""; return ["video/mp4;codecs=avc1.640028,mp4a.40.2", "video/mp4;codecs=avc1.42E01F,mp4a.40.2", "video/mp4;codecs=avc1,mp4a.40.2", "video/mp4", "video/webm;codecs=vp9,opus", "video/webm"].find((t) => MediaRecorder.isTypeSupported(t)) || ""; };
  function wrap(g, text, maxW) { const out = []; let cur = ""; for (const w of String(text).split(/\s+/)) { const t = cur ? cur + " " + w : w; if (g.measureText(t).width > maxW && cur) { out.push(cur); cur = w; } else cur = t; } if (cur) out.push(cur); return out; }

  async function loadMedia(files) {
    const out = [];
    for (const f of files || []) {
      const url = URL.createObjectURL(f);
      if (f.type.startsWith("image/")) { const img = new Image(); img.src = url; try { await img.decode(); out.push({ kind: "image", el: img, url }); } catch (e) { URL.revokeObjectURL(url); } }
      else if (f.type.startsWith("video/")) { const v = document.createElement("video"); v.muted = true; v.loop = true; v.playsInline = true; v.preload = "auto"; v.src = url;
        try { await new Promise((ok, no) => { v.onloadeddata = ok; v.onerror = no; setTimeout(no, 8000); }); out.push({ kind: "video", el: v, url }); } catch (e) { URL.revokeObjectURL(url); } }
    }
    return out;
  }

  function music(ac, dest, style, total, segStarts) {
    const m = MOOD[style] || MOOD.default; const beat = 60 / m.bpm; const t0 = ac.currentTime + 0.05; const out = ac.createGain(); out.gain.value = 0.16; out.connect(dest);
    const note = (f, at, len, type, vol) => { const o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.value = f; g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(vol, at + 0.04); g.gain.exponentialRampToValueAtTime(0.0008, at + len); o.connect(g); g.connect(out); o.start(at); o.stop(at + len + 0.05); };
    const prog = [0, 5, 3, 4]; // i - vi - iv - v style movement in scale steps
    for (let bar = 0, t = 0; t < total; bar++, t += beat * 4) {
      const root = m.base * Math.pow(2, [0, 9, 5, 7][bar % 4] / 12);
      for (const st of [0, 4, 7]) note(root * Math.pow(2, st / 12) / 2, t0 + t, beat * 4, "sine", 0.22);            // pad chord
      for (let k = 0; k < 4; k++) note(root * Math.pow(2, m.scale[(bar + k * 2) % m.scale.length] / 12), t0 + t + k * beat, beat * 0.9, m.wave, 0.18); // arpeggio
      if (m.kick) for (let k = 0; k < 4; k++) { const o = ac.createOscillator(), g = ac.createGain(), at = t0 + t + k * beat; o.frequency.setValueAtTime(120, at); o.frequency.exponentialRampToValueAtTime(40, at + 0.15); g.gain.setValueAtTime(0.5, at); g.gain.exponentialRampToValueAtTime(0.001, at + 0.18); o.connect(g); g.connect(out); o.start(at); o.stop(at + 0.2); }
      void prog;
    }
    // soft whoosh at every scene change
    const len = Math.floor(ac.sampleRate * 0.5), buf = ac.createBuffer(1, len, ac.sampleRate), d = buf.getChannelData(0); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2);
    for (const s of segStarts.slice(1)) { const src = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(); src.buffer = buf; f.type = "bandpass"; f.frequency.setValueAtTime(400, t0 + s - 0.3); f.frequency.exponentialRampToValueAtTime(3000, t0 + s); g.gain.value = 0.5; src.connect(f); f.connect(g); g.connect(out); src.start(t0 + s - 0.35); }
    return out;
  }

  // variation: {title, segments:[{start_sec,end_sec,narration,on_screen_text,segment_role}]}
  // Headline text from a script, without stray lengths like "(30 s)" or brackets; empty when nothing readable is left.
  function cleanHead(x) {
    const t = String(x || "").replace(/\(([^)]*)\)/g, (m, a) => /\d\s*(s|secs?|seconds?|mins?|minutes?|h|hrs?|hours?)\b/i.test(a) ? " " : m)
      .replace(/\b\d+\s+s\b|\b\d+(\.\d+)?\s*(secs?|seconds?|mins?|minutes?)\b\.?/gi, " ").replace(/[()[\]{}]/g, " ").replace(/\s+/g, " ").replace(/^[\s,.;:·–—-]+|[\s,;:·–—-]+$/g, "").trim();
    return /\p{L}{2,}/u.test(t) ? t : "";
  }
  async function render(variation, o, onProgress, signal) {
    if (!canRecord()) throw new Error("This browser can't record video. Use the MmannXdream app, Chrome or Edge.");
    const segs = (variation.segments || []).map((s) => { const c = window.MXAnim ? MXAnim.cleanLine(s.narration) : { speaker: null, text: String(s.narration || "") };
      return { a: +s.start_sec || 0, b: +s.end_sec || 0, text: String(s.on_screen_text || ""), say: c.text, speaker: s.speaker || c.speaker || "", role: s.segment_role || "" }; }).filter((s) => s.b > s.a).sort((x, y) => x.a - y.a);
    if (!segs.length) throw new Error("The script has no scenes.");
    // headline (big text at the top): auto from the script, the owner's own text, or none
    const hd = o.headline || {}; const auto = segs.map((s) => cleanHead(s.text)); if (!auto[0] && segs[0].text) auto[0] = cleanHead(variation.title);
    segs.forEach((s, i) => { s.head = hd.mode === "off" ? "" : hd.mode === "custom" ? (i === 0 ? String(hd.text || "").replace(/\s+/g, " ").trim().slice(0, 90) : "") : auto[i]; });
    let total = segs[segs.length - 1].b;
    if (total > 600) throw new Error("Videos longer than 10 minutes are made with the video factory on a computer (tvf faceless --script-file).");
    const [aw, ah] = (o.aspect || "9:16").split(":").map(Number); const short = { "720p": 720, "1080p": 1080, "4K": 1080 }[o.res] || 1080;
    const W = aw <= ah ? short : Math.round(short * aw / ah), H = aw <= ah ? Math.round(short * ah / aw) : short; const u = Math.min(W, H) / 1080;
    const c = document.createElement("canvas"); c.width = W; c.height = H; const g = c.getContext("2d");
    const pal = PAL[o.style] || PAL.Cinematic; const media = await loadMedia(o.media);
    const AC = window.AudioContext || window.webkitAudioContext; const ac = new AC(); const dest = ac.createMediaStreamDestination();
    const A = window.MXAnim;
    const castList = A ? (o.cast && o.cast.length ? o.cast : A.cast(o.prompt || "", o.type, o.style)) : [];
    const who = (sp) => { const n = String(sp || "").toLowerCase(); if (!n || /narrat/.test(n)) return -1; return castList.findIndex((c) => c.name.toLowerCase() === n || c.kind === n || n.includes(c.kind) || n.includes(c.name.toLowerCase())); };
    // voice-over: each line is spoken by its character's voice; a scene is stretched if its line needs longer
    const voiced = segs.map(() => null);
    const vo = o.voice && o.voice.mode && o.voice.mode !== "none" && window.MXVoice ? o.voice : null;
    if (vo) {
      const pickAuto = vo.mode === "auto" ? MXVoice.autoPicker(vo.list || await MXVoice.voices(), vo.lang) : null;
      try { for (let i = 0; i < segs.length; i++) {
        if (signal && signal.aborted) throw new Error("Stopped.");
        const sg = segs[i]; if (!sg.say) continue;
        const ci = who(sg.speaker); const solo = !sg.speaker && castList.length === 1;
        const kind = ci >= 0 ? castList[ci].kind : solo ? castList[0].kind : "narrator";
        const name = ci >= 0 ? castList[ci].name : solo ? castList[0].name : (sg.speaker || "Narrator");
        const id = pickAuto ? pickAuto(kind, name) : vo.id;
        if (!id) throw new Error("No voice is available here. Pick “No voice”, or set up voices (see the ⓘ next to Voice).");
        onProgress && onProgress(0, `Recording voice ${i + 1}/${segs.length}…`);
        const wav = await MXVoice.synth(id, sg.say, vo.speed || 1); if (!wav) continue;
        voiced[i] = await ac.decodeAudioData(wav);
      } } catch (e) { try { ac.close(); } catch (x) {} throw e; }
      let shift = 0;
      for (let i = 0; i < segs.length; i++) { const sg = segs[i]; sg.a += shift; sg.b += shift; if (voiced[i]) { const need = voiced[i].duration + 0.45; if (sg.b - sg.a < need) { shift += need - (sg.b - sg.a); sg.b = sg.a + need; } } }
      total = segs[segs.length - 1].b;
    }
    // music: a generated genre, your own track (uploaded or downloaded), or none
    const silent = () => { const z = ac.createGain(); z.gain.value = 0; const s0 = ac.createOscillator(); s0.connect(z); z.connect(dest); s0.start(); };
    const mu = o.music === false ? { mode: "none" } : typeof o.music === "object" && o.music ? o.music : { mode: "genre" };
    const vol = (mu.volume == null ? 0.8 : mu.volume) * (vo ? 0.45 : 1);
    if (mu.mode === "track" && mu.track && window.MXMusic) { silent(); await MXMusic.playTrack(ac, dest, mu.track, total, vol); }
    else if (mu.mode !== "none" && window.MXMusic) { silent(); MXMusic.generate(ac, dest, mu.genre || MXMusic.forStyle(o.style), total, segs.map((s) => s.a), vol); }
    else if (mu.mode !== "none") music(ac, dest, o.style, total, segs.map((s) => s.a)); else silent();
    // filter: the frame is drawn on c, then graded onto the recorded canvas
    const flt = o.filter && o.filter.id && o.filter.id !== "none" && window.MXFilter ? o.filter : null;
    const outC = flt ? Object.assign(document.createElement("canvas"), { width: W, height: H }) : c; const og = flt ? outC.getContext("2d") : null;
    const stream = new MediaStream([...outC.captureStream(30).getVideoTracks(), ...dest.stream.getAudioTracks()]);
    const mt = mime(); const rec = new MediaRecorder(stream, { mimeType: mt || undefined, videoBitsPerSecond: short >= 1080 ? 6e6 : 3.5e6, audioBitsPerSecond: 128000 });
    const chunks = []; rec.ondataavailable = (e) => e.data.size && chunks.push(e.data); const stopped = new Promise((r) => (rec.onstop = r));
    const look = o.look || (media.length ? "pictures" : "2d");
    const sceneKind = A ? A.sceneFor(o.prompt || "", o.style, o.type) : "studio";
    let world3d = null; if (look === "3d" && A) { try { world3d = await A.make3D(sceneKind, W, H, { noMoon: castList.some((c) => c.kind === "moon") }); } catch (e) { world3d = null; } }
    const groundCast = castList.filter((c) => !A.KINDS[c.kind].float), floatCast = castList.filter((c) => A.KINDS[c.kind].float);
    const slots = groundCast.length === 1 ? [0.5] : groundCast.length === 2 ? [0.3, 0.7] : [0.2, 0.5, 0.8];
    const segSpeaker = segs.map((sg) => { const i = who(sg.speaker); return i >= 0 ? i : (!sg.speaker && castList.length === 1 ? 0 : -1); });
    const capPages = segs.map((sg, i) => A ? (voiced[i] ? A.pages(sg.say, sg.a + 0.15, Math.min(sg.b, sg.a + 0.3 + voiced[i].duration)) : A.pages(sg.say, sg.a, sg.b)) : []);
    const speakerColor = (i) => i < 0 ? "#5b5f97" : ({ bunny: "#ff7aa8", cat: "#f08a2b", bear: "#a8714a", fox: "#e2622a", owl: "#8a6a50", dino: "#3fa34a", robot: "#3f9bd0", kid: "#7b5cff", moon: "#d9a92c", star: "#e0a81c" }[castList[i].kind] || "#9b6bff");
    const bokeh = Array.from({ length: 14 }, (_, i) => ({ x: Math.random(), y: Math.random(), r: 0.08 + Math.random() * 0.22, s: 0.02 + Math.random() * 0.05, c: pal[1 + (i % 3)] }));
    for (const m of media) if (m.kind === "video") m.el.play().catch(() => {});
    // ---- editorial motion graphics: numbered cards with an icon, title and the line, floating over paper ----
    const ACC = ["#2f6fe0", "#e0353b", "#1f9d55", "#7b5cff", "#f08a2b", "#0fa3b1"];
    const cardTitle = (sg, j) => { const tt = String(sg.text || "").trim() || String(sg.say || "").split(/\s+/).slice(0, 3).join(" "); return String(j + 1).padStart(2, "0") + " · " + tt.toUpperCase().slice(0, 40); };
    const rrect = (x, y, w, h, r) => { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); };
    function card(j, cx, cy, sc, alpha, rot, reveal) {
      const sg = segs[j]; const cw = Math.min(W * 0.86, 900 * u), pad = 34 * u, icon = 120 * u, acc = ACC[j % ACC.length];
      g.save(); g.translate(cx, cy); g.rotate(rot); g.scale(sc, sc); g.globalAlpha = alpha;
      g.font = `800 ${Math.round(54 * u)}px "Arial Narrow", "Roboto Condensed", system-ui, sans-serif`; const tl = wrap(g, cardTitle(sg, j), cw - icon - pad * 3).slice(0, 2);
      g.font = `500 ${Math.round(30 * u)}px system-ui, sans-serif`; const words = String(sg.say || "").split(/\s+/); const shown = words.slice(0, Math.ceil(words.length * reveal)).join(" ");
      const bl = wrap(g, shown, cw - icon - pad * 3).slice(0, 5); const ch = Math.max(icon + pad * 2, pad * 2 + tl.length * 60 * u + 16 * u + bl.length * 40 * u);
      g.shadowColor = "rgba(20,30,60,.22)"; g.shadowBlur = 40 * u; g.shadowOffsetY = 16 * u; g.fillStyle = "#fff"; rrect(-cw / 2, -ch / 2, cw, ch, 18 * u); g.fill(); g.shadowColor = "transparent";
      g.fillStyle = acc; g.fillRect(cw / 2 - 10 * u, -ch / 2 + 16 * u, 6 * u, ch - 32 * u);
      g.fillStyle = acc; rrect(-cw / 2 + pad, -ch / 2 + pad, icon, icon, 20 * u); g.fill();
      const em = (A && A.emojiFor(sg.say + " " + sg.text)) || "✦"; g.font = `${Math.round(70 * u)}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`; g.textAlign = "center"; g.fillStyle = "#fff"; g.fillText(em, -cw / 2 + pad + icon / 2, -ch / 2 + pad + icon * 0.68);
      g.textAlign = "left"; const tx = -cw / 2 + pad * 2 + icon; let ty = -ch / 2 + pad + 50 * u;
      g.fillStyle = "#1d2433"; g.font = `800 ${Math.round(54 * u)}px "Arial Narrow", "Roboto Condensed", system-ui, sans-serif`; for (const l of tl) { g.fillText(l, tx, ty); ty += 60 * u; }
      ty += 6 * u; g.fillStyle = "#4b5263"; g.font = `500 ${Math.round(30 * u)}px system-ui, sans-serif`; for (const l of bl) { g.fillText(l, tx, ty); ty += 40 * u; }
      g.restore();
    }
    function drawMotion(t, i, s, k) {
      g.fillStyle = "#f2f1ee"; g.fillRect(0, 0, W, H);
      const hl = g.createRadialGradient(W * (0.5 + 0.2 * Math.sin(t * 0.3)), H * 0.4, 0, W / 2, H * 0.4, Math.max(W, H) * 0.7); hl.addColorStop(0, "rgba(255,255,255,.9)"); hl.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = hl; g.fillRect(0, 0, W, H);
      g.fillStyle = "rgba(30,40,70,.08)"; const step = 46 * u; for (let y = (t * 6 * u) % step; y < H; y += step) for (let x = 0; x < W; x += step) g.fillRect(x, y, 3 * u, 3 * u);
      for (let back = 3; back >= 1; back--) { const j = i - back; if (j < 0) continue; const d = back - Math.min(1, (t - s.a) / 0.6);
        const sx = (j % 2 ? 1 : -1) * W * (0.2 + 0.06 * d), sy = -H * (0.12 + 0.1 * d) + Math.sin(t * 0.8 + j) * 8 * u;
        card(j, W / 2 + sx, H / 2 + sy, Math.max(0.35, 0.78 - 0.14 * d), Math.max(0, 0.55 - 0.15 * d), (j % 2 ? 1 : -1) * 0.04, 1); }
      const p = A ? A.spring((t - s.a) / 0.55) : 1; const reveal = Math.min(1, k / 0.7 + 0.15);
      card(i, W / 2, H / 2 + (1 - p) * 120 * u + Math.sin(t * 1.1) * 5 * u, 0.86 + 0.14 * p, Math.min(1, p * 1.4), -0.015 * (1 - p) + 0.008 * Math.sin(t * 0.7), reveal);
    }
    const draw = (t) => {
      const i = Math.max(0, segs.findIndex((s) => t >= s.a && t < s.b)); const s = segs[i < 0 ? segs.length - 1 : i]; const k = (t - s.a) / Math.max(0.01, s.b - s.a);
      if (look === "motion") { drawMotion(t, i, s, k);
        g.fillStyle = "rgba(0,0,0,.08)"; g.fillRect(0, 0, W, 10 * u); g.fillStyle = ACC[i % ACC.length]; g.fillRect(0, 0, W * (t / total), 10 * u);
        const fd = t < 0.4 ? 1 - t / 0.4 : total - t < 0.5 ? 1 - (total - t) / 0.5 : 0; if (fd > 0) { g.fillStyle = `rgba(0,0,0,${Math.min(1, fd)})`; g.fillRect(0, 0, W, H); } return; }
      const sp = segSpeaker[i]; const talkNow = voiced[i] ? (t >= s.a + 0.15 && t < s.a + 0.15 + voiced[i].duration) : k < 0.97;
      // camera: wide / medium / close on whoever is speaking, eased in at each scene
      const shots = [1, 1.14, 1.3]; const z0 = i ? shots[(i - 1) % 3] : 1, z1 = shots[i % 3]; const e = A ? A.ease((t - s.a) / 0.7) : 1; const z = look === "pictures" ? 1 : z0 + (z1 - z0) * e;
      const focusX = sp >= 0 && !A.KINDS[castList[sp].kind].float ? slots[groundCast.indexOf(castList[sp])] * W : W / 2; const half = W / (2 * z); const fx = Math.max(half, Math.min(W - half, W / 2 + (focusX - W / 2) * (z - 1) / 0.3));   // never show past the scene's edges
      g.fillStyle = pal[0]; g.fillRect(0, 0, W, H);
      if (look === "3d" && world3d) g.drawImage(world3d.render(t), 0, 0, W, H);   // the 3D world has its own camera
      g.save(); g.translate(W / 2, H * 0.62); g.scale(z, z); g.translate(-fx, -H * 0.62);
      let gy = H * 0.8;
      if (look === "3d" && world3d) { gy = H * 0.8; }
      else if (look === "2d" && A) { gy = A.scene(g, sceneKind, W, H, t, t * 18, { moonChar: floatCast.some((c) => c.kind === "moon"), pal }); }
      else {
        const m = media.length ? media[i % media.length] : null;
        if (m) { const el = m.el, mw = el.videoWidth || el.naturalWidth || W, mh = el.videoHeight || el.naturalHeight || H; const zz = 1.04 + 0.08 * k; const sc = Math.max(W / mw, H / mh) * zz; const px = (i % 2 ? -1 : 1) * 0.03 * W * (k - 0.5);
          g.drawImage(el, (W - mw * sc) / 2 + px, (H - mh * sc) / 2, mw * sc, mh * sc); }
        else { const gr = g.createLinearGradient(0, 0, W, H); gr.addColorStop(0, pal[0]); gr.addColorStop(1, pal[1]); g.fillStyle = gr; g.fillRect(0, 0, W, H); }
      }
      if (look !== "pictures" && A) {
        const cs = Math.min(W, H) * 0.105;
        groundCast.forEach((c, j) => { const ci = castList.indexOf(c); const x = slots[j] * W; const lookTo = sp >= 0 && sp !== ci ? Math.sign((slots[groundCast.indexOf(castList[sp])] ?? 0.5) * W - x) || 0 : 0;
          A.character(g, c.kind, x, gy, cs, { t: t + j * 0.7, talk: sp === ci && talkNow, look: lookTo, flip: groundCast.length > 1 && j === groundCast.length - 1 }); });
      }
      g.restore();
      if (look !== "pictures" && A) { const cs = Math.min(W, H) * 0.105;   // floating characters (moon, star) stay steady while the camera moves
        floatCast.forEach((c, j) => { const ci = castList.indexOf(c); A.character(g, c.kind, W * (0.8 - j * 0.6), H * 0.22 + cs * 1.2, cs * 0.95, { t, talk: sp === ci && talkNow, look: -1, sleepy: /bedtime/i.test(o.style || "") && i === segs.length - 1 }); }); }
      if (look === "pictures") { const gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, "rgba(0,0,0,.35)"); gr.addColorStop(0.45, "rgba(0,0,0,0)"); gr.addColorStop(1, "rgba(0,0,0,.55)"); g.fillStyle = gr; g.fillRect(0, 0, W, H); }
      g.textAlign = "center"; g.lineJoin = "round";
      if (s.head && o.capStyle !== "ugc" && (i === 0 || /hook|cta/i.test(s.role))) { const pop = Math.min(1, (t - s.a) / 0.3); const sc = 0.85 + 0.15 * (1 - Math.pow(1 - pop, 3)); const out = Math.min(1, (s.b - t) / 0.3); g.save(); g.globalAlpha = Math.min(pop, out, (t - s.a) < 3 ? 1 : Math.max(0, 1 - (t - s.a - 3) / 0.4)); g.translate(W / 2, H * 0.11); g.scale(sc, sc);
        let fs = 70; g.font = `900 ${Math.round(fs * u)}px system-ui, sans-serif`; let lines = wrap(g, s.head.toUpperCase(), W * 0.84);
        while (lines.length > 2 && fs > 40) { fs -= 6; g.font = `900 ${Math.round(fs * u)}px system-ui, sans-serif`; lines = wrap(g, s.head.toUpperCase(), W * 0.84); } lines = lines.slice(0, 3);
        lines.forEach((l, j) => { const y = j * fs * 1.17 * u; g.lineWidth = 14 * u; g.strokeStyle = "#000"; g.strokeText(l, 0, y); g.fillStyle = "#fff"; g.fillText(l, 0, y); }); g.restore(); }
      if (o.captions !== false && A) { const pg = capPages[i].find((p) => t >= p.a && t < p.b) || null;
        const name = sp >= 0 ? castList[sp].name : (s.speaker && !/narrat/i.test(s.speaker) ? s.speaker : (s.speaker ? "Narrator" : ""));
        const ugc = o.capStyle === "ugc"; A.drawCaptions(g, W, H, t, pg, { y: ugc ? H * 0.2 : look === "pictures" ? H * 0.74 : H * (H > W ? 0.33 : 0.3), size: ugc ? 62 : undefined, speaker: ugc ? "" : name, speakerColor: speakerColor(sp), emoji: o.emoji !== false }); }
      g.fillStyle = "rgba(255,255,255,.18)"; g.fillRect(0, 0, W, 10 * u); g.fillStyle = pal[2]; g.fillRect(0, 0, W * (t / total), 10 * u);
      const edge = Math.min(t - s.a, s.b - t); const fade = t < 0.4 ? 1 - t / 0.4 : total - t < 0.5 ? 1 - (total - t) / 0.5 : edge < 0.12 ? (0.12 - edge) / 0.12 * 0.35 : 0;
      if (fade > 0) { g.fillStyle = `rgba(0,0,0,${Math.min(1, fade)})`; g.fillRect(0, 0, W, H); }
    };
    try {
      const drawF = flt ? (t) => { draw(t); MXFilter.apply(og, c, W, H, flt.id, flt.k == null ? 1 : flt.k, t); } : draw;
      drawF(0); await ac.resume(); rec.start(1000); const start = performance.now(); const t0 = ac.currentTime;
      if (vo) { const vg = ac.createGain(); vg.gain.value = vo.volume == null ? 1 : vo.volume; vg.connect(dest); voiced.forEach((b, i) => { if (!b) return; const src = ac.createBufferSource(); src.buffer = b; src.connect(vg); src.start(t0 + segs[i].a + 0.15); }); }
      // Frames come from requestAnimationFrame; when the window is hidden or minimised (rAF stops), a worker clock keeps it going.
      // pause/resume from the task list: recorder, audio clock and source clips stop together; the frame clock skips the pause
      let pausedMs = 0, pausedAt = 0, lastStep = performance.now();
      const offPause = o.task && window.MXTasks ? MXTasks.bindPause(o.task, { rec, ac, vids: () => media.filter((m) => m.kind === "video").map((m) => m.el) }) : () => {};
      const offClock = o.task ? o.task.onPause((p) => { if (p) pausedAt = performance.now(); else if (pausedAt) { pausedMs += performance.now() - pausedAt; pausedAt = 0; } }) : () => {};
      const wk = (() => { try { const u = URL.createObjectURL(new Blob(["setInterval(() => postMessage(0), 33)"], { type: "text/javascript" })); const w = new Worker(u); setTimeout(() => URL.revokeObjectURL(u), 5000); return w; } catch (e) { return null; } })();
      await new Promise((ok, no) => { let done = false;
        const step = () => { lastStep = performance.now(); if (done) return; if (signal && signal.aborted) { done = true; return no(new Error("Stopped.")); } if (o.task && o.task.paused) return; const t = (performance.now() - start - pausedMs) / 1000; if (t >= total) { done = true; drawF(total - 0.001); return ok(); } drawF(t); onProgress && onProgress(t / total); };
        const raf = () => { if (done) return; step(); requestAnimationFrame(raf); }; requestAnimationFrame(raf);
        if (wk) { wk.onmessage = () => { if (document.hidden || performance.now() - lastStep > 120) step(); }; wk.onerror = () => {}; } })
        .finally(() => { offPause(); offClock(); if (wk) wk.terminate(); if (rec.state !== "inactive") rec.stop(); });
      await stopped;
      const type = (mt || "video/webm").split(";")[0]; return { blob: new Blob(chunks, { type }), mime: type, ext: type.includes("mp4") ? "mp4" : "webm", seconds: total, w: W, h: H };
    } finally { try { ac.close(); } catch (e) {} if (world3d) world3d.dispose(); for (const m of media) { if (m.kind === "video") { m.el.pause(); m.el.removeAttribute("src"); try { m.el.load(); } catch (e) {} } setTimeout(() => URL.revokeObjectURL(m.url), 1000); } }
  }
  window.MXMake = { render, canRecord, cleanHead };
})();
