// MXMusic: music for "Make the video", all generated in code (no samples, no copyright):
// 13 genres with their own tempo, scale, chords, instruments and drum pattern, plus playback of your own track
// (uploaded or downloaded) with fades. Everything renders into a Web Audio node graph that gets recorded with the video.
(function () {
  const GENRES = [
    { id: "lullaby", name: "Lullaby", bpm: 62, scale: [0, 2, 4, 7, 9], prog: [0, 3, 4, 0], pad: "sine", lead: "sine", leadOct: 2, arp: [0, 2, 4, 2], drums: null, verb: 0.5 },
    { id: "lofi", name: "Lo-fi chill", bpm: 78, scale: [0, 2, 3, 5, 7, 9, 10], prog: [1, 4, 0, 5], seventh: true, pad: "triangle", lead: "triangle", leadOct: 1, arp: [0, 2, 4, 6], drums: { k: "x.....x...x.....", s: "....x.......x...", h: "x.x.x.x.x.x.x.x." }, swing: 0.12, lp: 1800, verb: 0.25 },
    { id: "cinematic", name: "Cinematic epic", bpm: 72, scale: [0, 2, 3, 5, 7, 8, 10], prog: [0, 5, 2, 6], pad: "sawtooth", lead: "sawtooth", leadOct: 1, arp: [0, 4, 2, 4], drums: { k: "x.......x.......", t: "....x.......x.xx" }, bass: true, lp: 2600, verb: 0.55 },
    { id: "pop", name: "Upbeat pop", bpm: 112, scale: [0, 2, 4, 5, 7, 9, 11], prog: [0, 4, 5, 3], pad: "triangle", lead: "square", leadOct: 1, arp: [0, 2, 4, 2, 0, 4, 2, 4], drums: { k: "x...x...x...x...", s: "....x.......x...", h: "..x...x...x...x." }, bass: true, verb: 0.15 },
    { id: "hiphop", name: "Hip-hop beat", bpm: 88, scale: [0, 2, 3, 5, 7, 8, 10], prog: [0, 0, 5, 4], pad: "sine", lead: "triangle", leadOct: 1, arp: [0, 2, 4], drums: { k: "x.....x.x.......", s: "....x.......x...", h: "x.x.x.x.x.x.x.xx" }, bass808: true, verb: 0.1 },
    { id: "edm", name: "Electronic / EDM", bpm: 126, scale: [0, 2, 3, 5, 7, 8, 10], prog: [0, 5, 2, 6], pad: "sawtooth", lead: "sawtooth", leadOct: 1, arp16: true, arp: [0, 2, 4, 7], drums: { k: "x...x...x...x...", s: "....x.......x...", h: "..x...x...x...x." }, bass: true, lp: 5000, verb: 0.2 },
    { id: "acoustic", name: "Acoustic / folk", bpm: 96, scale: [0, 2, 4, 5, 7, 9, 11], prog: [0, 3, 0, 4], pad: null, lead: "triangle", pluck: true, leadOct: 1, arp: [0, 2, 4, 2, 0, 2, 4, 2], drums: { h: "x...x...x...x..." }, verb: 0.2 },
    { id: "ambient", name: "Ambient / calm", bpm: 60, scale: [0, 2, 4, 6, 7, 9, 11], prog: [0, 4, 1, 3], pad: "sine", lead: "sine", leadOct: 2, arp: [0, 4], drums: null, verb: 0.75 },
    { id: "synthwave", name: "Synthwave / retro", bpm: 100, scale: [0, 2, 3, 5, 7, 8, 10], prog: [0, 5, 6, 4], pad: "sawtooth", lead: "square", leadOct: 1, arp: [0, 2, 4, 7, 4, 2], drums: { k: "x...x...x...x...", s: "....x.......x...", h: "x.x.x.x.x.x.x.x." }, bass8: true, lp: 3200, verb: 0.4 },
    { id: "cartoon", name: "Cartoon / playful", bpm: 120, scale: [0, 2, 4, 5, 7, 9, 11], prog: [0, 3, 4, 0], pad: null, lead: "square", leadOct: 1, arp: [0, 4, 2, 5, 4, 7], drums: { k: "x.......x.......", w: "..x...x...x.x..." }, bass: true, verb: 0.1 },
    { id: "suspense", name: "Suspense / mystery", bpm: 68, scale: [0, 1, 3, 5, 6, 8, 10], prog: [0, 1, 0, 6], pad: "sawtooth", lead: "sine", leadOct: 2, arp: [0, 1], drums: { k: "x..x............" }, drone: true, lp: 1400, verb: 0.6 },
    { id: "indian", name: "Indian / classical feel", bpm: 84, scale: [0, 1, 4, 5, 7, 8, 11], prog: [0, 0, 3, 4], pad: null, lead: "sawtooth", pluck: true, bend: true, leadOct: 1, arp: [0, 2, 3, 4, 3, 2], drums: { tb: "x..x..x.x..x.x.." }, drone: true, verb: 0.35 },
    { id: "corporate", name: "Inspiring / corporate", bpm: 108, scale: [0, 2, 4, 5, 7, 9, 11], prog: [0, 4, 5, 3], pad: "triangle", lead: "triangle", leadOct: 1, arp: [0, 2, 4, 2, 0, 2, 4, 2], drums: { k: "x.......x.......", h: "..x...x...x...x." }, bass: true, verb: 0.3 },
  ];
  const BY = Object.fromEntries(GENRES.map((g) => [g.id, g]));
  const FOR_STYLE = { "Calm kids bedtime": "lullaby", "Cartoon": "cartoon", "Anime": "synthwave", "Documentary": "ambient", "Product ad": "pop", "Explainer": "corporate", "Faceless voiceover": "lofi", "Cinematic": "cinematic" };
  const forStyle = (style) => FOR_STYLE[style] || "cinematic";

  function noiseBuf(ac, sec) { const n = Math.floor(ac.sampleRate * sec), b = ac.createBuffer(1, n, ac.sampleRate), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1; return b; }
  function reverb(ac, seconds) { const n = Math.floor(ac.sampleRate * seconds), b = ac.createBuffer(2, n, ac.sampleRate); for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 2.6); } const cv = ac.createConvolver(); cv.buffer = b; return cv; }

  // Build the soundtrack for `total` seconds into `dest`. Returns the output gain node.
  function generate(ac, dest, genreId, total, segStarts = [], volume = 0.8) {
    const G = BY[genreId] || BY.cinematic; const t0 = ac.currentTime + 0.08; const beat = 60 / G.bpm, step = beat / 4; const root = 220 * Math.pow(2, ((genreId.length * 3) % 7 - 3) / 12);
    const out = ac.createGain(); out.gain.value = 0.0001; out.gain.setValueAtTime(0.0001, t0); out.gain.linearRampToValueAtTime(0.26 * volume, t0 + 1.2); out.gain.setValueAtTime(0.26 * volume, t0 + Math.max(1.3, total - 1.6)); out.gain.linearRampToValueAtTime(0.0001, t0 + total);
    let bus = out; if (G.lp) { const f = ac.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = G.lp; f.connect(out); bus = f; }
    out.connect(dest);
    if (G.verb) { const rv = reverb(ac, 2.4), wet = ac.createGain(); wet.gain.value = G.verb; rv.connect(wet); wet.connect(out); const send = ac.createGain(); send.gain.value = 0.6; send.connect(rv); bus._send = send; }
    const nb = noiseBuf(ac, 1);
    const freq = (deg, oct = 0) => { const s = G.scale; const o = Math.floor(deg / s.length); return root * Math.pow(2, (s[((deg % s.length) + s.length) % s.length] + 12 * (o + oct)) / 12); };
    const tone = (f, at, len, type, vol, opt = {}) => { const o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.setValueAtTime(f * (opt.bend ? 0.97 : 1), at); if (opt.bend) o.frequency.linearRampToValueAtTime(f, at + 0.08);
      if (opt.detune) o.detune.value = opt.detune; const a = opt.pluck ? 0.005 : 0.04; g.gain.setValueAtTime(0.0001, at); g.gain.linearRampToValueAtTime(vol, at + a); g.gain.exponentialRampToValueAtTime(0.0008, at + (opt.pluck ? Math.min(len, 0.6) : len));
      o.connect(g); g.connect(bus); if (bus._send) g.connect(bus._send); o.start(at); o.stop(at + len + 0.1); };
    const hit = (kind, at) => {
      if (kind === "k" || kind === "t" || kind === "tb") { const o = ac.createOscillator(), g = ac.createGain(); const f0 = kind === "k" ? 130 : kind === "t" ? 110 : 320, f1 = kind === "k" ? 42 : kind === "t" ? 60 : 180;
        o.frequency.setValueAtTime(f0, at); o.frequency.exponentialRampToValueAtTime(f1, at + (kind === "tb" ? 0.12 : 0.18)); g.gain.setValueAtTime(kind === "t" ? 0.6 : 0.7, at); g.gain.exponentialRampToValueAtTime(0.001, at + (kind === "t" ? 0.5 : 0.22)); o.connect(g); g.connect(out); o.start(at); o.stop(at + 0.6); return; }
      const src = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(); src.buffer = nb;
      f.type = kind === "h" ? "highpass" : kind === "w" ? "bandpass" : "bandpass"; f.frequency.value = kind === "h" ? 7000 : kind === "w" ? 1800 : 1500; f.Q.value = kind === "w" ? 8 : 0.8;
      const len = kind === "h" ? 0.04 : kind === "w" ? 0.05 : 0.16; g.gain.setValueAtTime(kind === "h" ? 0.18 : kind === "w" ? 0.5 : 0.42, at); g.gain.exponentialRampToValueAtTime(0.001, at + len);
      src.connect(f); f.connect(g); g.connect(out); if (bus._send && kind === "s") g.connect(bus._send); src.start(at); src.stop(at + len + 0.02);
    };
    if (G.drone) { for (const [m, type] of [[0, "sawtooth"], [7, "sawtooth"]]) { const o = ac.createOscillator(), f = ac.createBiquadFilter(), g = ac.createGain(); o.type = type; o.frequency.value = root / 2 * Math.pow(2, m / 12); f.type = "lowpass"; f.frequency.value = 600; g.gain.value = 0.06;
      o.connect(f); f.connect(g); g.connect(bus); o.start(t0); o.stop(t0 + total + 0.2); } }
    const bars = Math.ceil(total / (beat * 4));
    for (let bar = 0; bar < bars; bar++) {
      const tb = t0 + bar * beat * 4; if (tb > t0 + total) break; const deg = G.prog[bar % G.prog.length];
      if (G.pad) for (const d of [0, 2, 4].concat(G.seventh ? [6] : [])) tone(freq(deg + d), tb, beat * 4, G.pad, G.pad === "sawtooth" ? 0.05 : 0.09, { detune: (d - 2) * 4 });
      if (G.bass) for (let q = 0; q < 4; q++) tone(freq(deg, -2), tb + q * beat, beat * 0.9, "triangle", 0.22);
      if (G.bass8) for (let q = 0; q < 8; q++) tone(freq(deg, -2), tb + q * beat / 2, beat * 0.45, "sawtooth", 0.12);
      if (G.bass808) tone(freq(deg, -2), tb, beat * 2.5, "sine", 0.45);
      const stepLen = G.arp16 ? step : beat / 2; const n = Math.round(beat * 4 / stepLen);
      for (let i = 0; i < n; i++) { const at = tb + i * stepLen + (G.swing && i % 2 ? G.swing * stepLen : 0); if (!G.arp16 && !G.pluck && i % 2 && G.bpm < 90) continue;
        tone(freq(deg + G.arp[i % G.arp.length], G.leadOct - 1), at, stepLen * (G.pluck ? 2 : 1.6), G.lead, G.lead === "square" || G.lead === "sawtooth" ? 0.05 : 0.1, { pluck: G.pluck, bend: G.bend && i % 3 === 0 }); }
      if (G.drums) for (const [k, pat] of Object.entries(G.drums)) for (let i = 0; i < 16; i++) if (pat[i] === "x") { const at = tb + i * step + (G.swing && i % 2 ? G.swing * step : 0); if (at < t0 + total - 0.1) hit(k, at); }
    }
    // a soft whoosh into every new scene
    for (const s of segStarts.slice(1)) { const src = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(); src.buffer = nb; f.type = "bandpass"; f.frequency.setValueAtTime(400, t0 + s - 0.35); f.frequency.exponentialRampToValueAtTime(3000, t0 + s); g.gain.value = 0.2 * volume; src.connect(f); f.connect(g); g.connect(dest); src.start(t0 + Math.max(0, s - 0.4)); src.stop(t0 + s + 0.1); }
    return out;
  }
  // Your own track (uploaded or downloaded): loops if shorter than the video, fades in and out.
  async function playTrack(ac, dest, blob, total, volume = 0.8) {
    let buf; try { buf = await ac.decodeAudioData(await blob.arrayBuffer()); } catch (e) { throw new Error("That music file can't be played here. Use MP3, WAV, M4A or OGG."); }
    const src = ac.createBufferSource(), g = ac.createGain(); src.buffer = buf; src.loop = buf.duration < total; const t0 = ac.currentTime + 0.08;
    g.gain.setValueAtTime(0.0001, t0); g.gain.linearRampToValueAtTime(0.9 * volume, t0 + 0.6); g.gain.setValueAtTime(0.9 * volume, t0 + Math.max(0.7, total - 1.6)); g.gain.linearRampToValueAtTime(0.0001, t0 + total);
    src.connect(g); g.connect(dest); src.start(t0); src.stop(t0 + total + 0.1); return buf.duration;
  }
  // Free music search (Openverse: Creative Commons audio; only licences that allow commercial use and changes).
  async function search(q, page = 1) {
    const u = `https://api.openverse.org/v1/audio/?q=${encodeURIComponent(q)}&license_type=commercial,modification&page_size=20&page=${page}`;
    let r; try { r = await fetch(u, { headers: { Accept: "application/json" } }); } catch (e) { throw new Error("Couldn't reach the free music library. Check your internet connection."); }
    if (r.status === 429) throw new Error("Too many searches for now. Wait a minute and try again.");
    if (!r.ok) throw new Error("The free music library answered with an error (" + r.status + ").");
    const d = await r.json();
    return (d.results || []).filter((x) => x.url).map((x) => ({ id: x.id, title: x.title || "Untitled", creator: x.creator || "Unknown artist", url: x.url, page: x.foreign_landing_url || x.url,
      license: `CC ${String(x.license || "").toUpperCase()}${x.license_version ? " " + x.license_version : ""}`.replace("CC CC0", "CC0").replace("CC PDM", "Public domain"), licenseUrl: x.license_url || "", duration: x.duration ? x.duration / 1000 : null, source: x.source || x.provider || "", genres: x.genres || [] }));
  }
  async function download(track) {
    let r; try { r = await fetch(track.url); } catch (e) { throw Object.assign(new Error("This track's website doesn't let apps load the file directly."), { manual: true }); }
    if (!r.ok) throw Object.assign(new Error("The track couldn't be downloaded (" + r.status + ")."), { manual: true });
    const b = await r.blob(); if (b.size > 40e6) throw new Error("That track is over 40 MB.");
    return b;
  }
  const credit = (t) => `Music: "${t.title}" by ${t.creator} (${t.license})${t.source ? ", via " + t.source : ""}`;
  window.MXMusic = { GENRES, forStyle, generate, playTrack, search, download, credit };
})();
