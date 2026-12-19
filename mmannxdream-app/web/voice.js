// MXVoice: voice-over for made videos. Every engine returns WAV audio so the voice can be mixed into the recording.
//  - "hd":     Kokoro HD voices (54, free, offline) from the mxvoice voice server on this computer (mxvoice serve).
//  - "phone":  the phone's own text-to-speech voices (Android app).
//  - "system": the computer's own voices (desktop app: macOS say, Windows SAPI, Linux espeak-ng).
// The browser's speechSynthesis can't be recorded, so it's never offered for videos.
(function () {
  const KEY = "mx-voice-server";
  const server = () => { try { return (localStorage.getItem(KEY) || "http://127.0.0.1:8787").replace(/\/+$/, ""); } catch (e) { return "http://127.0.0.1:8787"; } };
  // Kokoro voices that suit each character when "Auto" is chosen (same table as mxvoice.py)
  const HD_CAST = { bunny: "af_sky", cat: "af_nicole", bear: "am_michael", fox: "am_puck", owl: "bm_george", dino: "am_fenrir", robot: "am_echo", kid: "af_bella", moon: "bf_emma", star: "af_nova", narrator: "af_heart" };
  const HD_LANG = { hi: ["hf_alpha", "hm_omega", "hf_beta", "hm_psi"], en: null };
  const FEMALE_KINDS = new Set(["bunny", "cat", "kid", "moon", "star", "narrator"]);
  let cache = null, cacheAt = 0;

  const withTimeout = (p, ms, msg) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error(msg)), ms))]);
  async function hdVoices() {
    try {
      const r = await withTimeout(fetch(server() + "/voices"), 2500, "timeout"); if (!r.ok) return [];
      return (await r.json()).map((v) => ({ id: "hd:" + v.id, name: v.name, lang: v.lang, language: v.language, gender: v.gender, engine: "hd" }));
    } catch (e) { return []; }
  }
  async function phoneVoices() {
    const N = window.MXNative; if (!N || !N.ttsVoices) return [];
    try { if (N.ttsInit) N.ttsInit(); } catch (e) {}
    for (let i = 0; i < 20; i++) { // the phone's speech engine starts in the background
      let list = []; try { list = JSON.parse(N.ttsVoices() || "[]"); } catch (e) {}
      if (list.length) return list.map((v) => ({ id: "phone:" + v.id, name: v.name, lang: v.lang, language: v.language || v.lang, gender: v.gender || "", engine: "phone" }));
      await new Promise((r) => setTimeout(r, 250));
    }
    return [];
  }
  async function systemVoices() {
    const D = window.MXDesktop; if (!D || !D.ttsVoices) return [];
    try { return (await D.ttsVoices() || []).map((v) => ({ id: "system:" + v.id, name: v.name, lang: v.lang, language: v.language || v.lang, gender: v.gender || "", engine: "system" })); } catch (e) { return []; }
  }
  async function voices(force) {
    if (cache && !force && Date.now() - cacheAt < 60000) return cache;
    const [a, b, c] = await Promise.all([hdVoices(), phoneVoices(), systemVoices()]);
    cache = [...a, ...b, ...c]; cacheAt = Date.now(); return cache;
  }

  // Android answers asynchronously through window.__mxTts
  const pending = new Map(); let seq = 0;
  window.__mxTts = (id, ok, data) => { const p = pending.get(id); if (!p) return; pending.delete(id); ok ? p.ok(data) : p.no(new Error(data || "The phone couldn't speak this line.")); };
  const b64ToBuf = (b64) => { const s = atob(b64); const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u.buffer; };

  const cleanText = (t) => String(t || "").replace(/[\u{1F000}-\u{1FAFF}☀-➿️‍]/gu, "").replace(/\[[^\]]*\]|\*+|#+/g, " ").replace(/\s+/g, " ").trim().slice(0, 3000);

  // Returns an ArrayBuffer with WAV audio.
  async function synth(id, text, speed = 1) {
    const t = cleanText(text); if (!t) return null;
    const [engine, vid] = [id.slice(0, id.indexOf(":")), id.slice(id.indexOf(":") + 1)];
    if (engine === "hd") {
      let r; try { r = await withTimeout(fetch(server() + "/tts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: t, voice: vid, speed }) }), 60000, "The voice server took too long."); }
      catch (e) { throw new Error("The HD voice server isn't running. On your computer run: mxvoice serve"); }
      if (!r.ok) { let m = ""; try { m = (await r.json()).error; } catch (e) {} throw new Error(m || "The voice server couldn't make this line."); }
      return r.arrayBuffer();
    }
    if (engine === "phone") {
      const N = window.MXNative; if (!N || !N.ttsSynth) throw new Error("Phone voices work in the MmannXdream Android app.");
      const rid = "t" + (++seq);
      return withTimeout(new Promise((ok, no) => { pending.set(rid, { ok: (b64) => ok(b64ToBuf(b64)), no }); N.ttsSynth(rid, vid, t, speed); }), 60000, "The phone's voice took too long.");
    }
    if (engine === "system") {
      const D = window.MXDesktop; if (!D || !D.ttsSynth) throw new Error("Computer voices work in the MmannXdream desktop app.");
      const u8 = await D.ttsSynth(vid, t, speed); return u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength);
    }
    throw new Error("Unknown voice: " + id);
  }

  const langCode = (lang) => /hindi/i.test(lang || "") ? "hi" : "en";
  const matchesLang = (v, lc) => lc === "hi" ? /^hi/i.test(v.lang) : /^en/i.test(v.lang);
  // Picks a voice for each speaker. kind = character kind ("bunny"…), or "narrator". Different characters get different voices.
  function autoPicker(list, lang) {
    const lc = langCode(lang); const used = new Map(); let n = 0;
    const hd = list.filter((v) => v.engine === "hd"); const hdIds = new Set(hd.map((v) => v.id.slice(3)));
    const pool = (() => { const pref = list.filter((v) => matchesLang(v, lc)); return pref.length ? pref : list; })();
    return (kind, name) => {
      const key = (name || kind || "narrator").toLowerCase(); if (used.has(key)) return used.get(key);
      let id = null;
      if (hd.length) {
        if (lc === "hi") { const hi = HD_LANG.hi.filter((x) => hdIds.has(x)); id = hi.length ? "hd:" + hi[n % hi.length] : null; }
        else { const want = HD_CAST[kind] || HD_CAST.narrator; const taken = new Set(used.values()); id = hdIds.has(want) && !taken.has("hd:" + want) ? "hd:" + want : null;
          if (!id) { const alt = hd.filter((v) => matchesLang(v, "en") && !taken.has(v.id)); id = alt.length ? alt[n % alt.length].id : null; } }
      }
      if (!id && pool.length) {
        const female = FEMALE_KINDS.has(kind); const taken = new Set(used.values());
        const pick = pool.filter((v) => !taken.has(v.id) && (!v.gender || (female ? v.gender === "female" : v.gender === "male")));
        id = (pick[0] || pool.filter((v) => !taken.has(v.id))[0] || pool[n % pool.length]).id;
      }
      n++; used.set(key, id); return id;
    };
  }

  let player = null;
  async function preview(id, text, speed) {
    stop(); const buf = await synth(id, text, speed); if (!buf) return;
    const url = URL.createObjectURL(new Blob([buf], { type: "audio/wav" })); player = new Audio(url); player.onended = () => URL.revokeObjectURL(url); await player.play();
  }
  function stop() { if (player) { player.pause(); player = null; } }
  function setServer(url) { try { localStorage.setItem(KEY, url); } catch (e) {} cache = null; }

  window.MXVoice = { voices, synth, preview, stop, autoPicker, server, setServer, cleanText, HD_CAST };
})();
