// MXEdit: the Edit team for the clip studio. Five agents polish every clip before rendering:
//   Trim editor (cuts on sentence boundaries), Hook writer (first-3-seconds title), Caption writer (caption + hashtags),
//   Style director (captions, zoom, progress bar, fades by content type) and QC reviewer (flags problems).
// Works offline with rules; with an AI model connected, one AI call writes the hooks and captions for all clips.
(function () {
  const AGENTS = [
    { id: "trim", icon: "✂", name: "Trim editor" },
    { id: "hook", icon: "✦", name: "Hook writer" },
    { id: "caption", icon: "#", name: "Caption writer" },
    { id: "style", icon: "◐", name: "Style director" },
    { id: "qc", icon: "✓", name: "QC reviewer" },
  ];
  const HOOK = /\b(secret|never|mistake|why|how|truth|actually|stop|best|worst|nobody|crazy|insane|biggest|problem|lesson|wrong|real|finally|imagine|wait|listen|important|changed|kabhi|sach|galti|kyun|kaise|raaz)\b/i;
  const STOP = new Set("the and that this with have from your just what when then they them there their about would could should been were will into because really like know think going here thing things want very more some also only even much make made than over well back yeah okay right gonna".split(" "));
  // Style by content type: captions look, slow zoom, top progress bar, fade in/out
  const STYLES = {
    auto: { caption: "yellow", emoji: true, zoom: true, bar: true, fade: true }, minute: { caption: "yellow", emoji: true, zoom: true, bar: true, fade: true },
    funny: { caption: "yellow", emoji: true, zoom: true, bar: false, fade: false }, trend: { caption: "yellow", emoji: true, zoom: true, bar: false, fade: false },
    quote: { caption: "white", zoom: true, bar: false, fade: true }, story: { caption: "white", zoom: true, bar: true, fade: true },
    podcast: { caption: "box", zoom: false, bar: true, fade: true }, educational: { caption: "box", zoom: false, bar: true, fade: true },
    promo: { caption: "yellow", emoji: true, zoom: true, bar: true, fade: false }, kids: { caption: "white", zoom: false, bar: false, fade: true },
  };
  const inClip = (cues, c) => cues.filter((q) => q.end > c.start + 0.05 && q.start < c.end - 0.05);
  const sentenceEnd = (t) => /[.!?…]["')\]]?$/.test(t.trim());
  const words = (t) => t.toLowerCase().match(/[a-zऀ-ॿ']{4,}/g) || [];

  function trim(c, cues, o) {
    if (!cues.length) return { ...c, notes: [] };
    const min = o.min, max = o.max; let s = c.start, e = c.end; const notes = [];
    // start: earliest cue in the first 6 s that opens with a hook word, else the cue that starts the clip
    const early = cues.filter((q) => q.start >= c.start - 2 && q.start <= c.start + 6);
    const hk = early.find((q) => HOOK.test(q.text.split(/\s+/).slice(0, 6).join(" ")));
    if (hk && hk.start !== c.start) { s = hk.start; notes.push("start moved to the hook line"); }
    else { const q = cues.find((q) => q.end > c.start); if (q && Math.abs(q.start - c.start) < 3) s = q.start; }
    // end: nearest cue end that finishes a sentence, inside the length range
    const ends = cues.filter((q) => q.end >= s + min && q.end <= s + max).map((q) => ({ t: q.end, full: sentenceEnd(q.text) }));
    const full = ends.filter((x) => x.full); const pool = full.length ? full : ends;
    if (pool.length) { const best = pool.reduce((a, b) => Math.abs(b.t - c.end) < Math.abs(a.t - c.end) ? b : a); if (Math.abs(best.t - e) > 0.2) notes.push(full.length ? "ends on a full sentence" : "ends on a caption boundary"); e = best.t; }
    if (e - s < min) e = s + min; if (e - s > max) e = s + max;
    return { ...c, start: Math.round(s * 10) / 10, end: Math.round(e * 10) / 10, notes };
  }
  function hookFor(c, cues) {
    const lines = inClip(cues, c); if (!lines.length) return c.hook || "";
    const pick = lines.slice(0, Math.max(3, Math.ceil(lines.length / 2))).sort((a, b) => (HOOK.test(b.text) + /\?/.test(b.text) * 0.8) - (HOOK.test(a.text) + /\?/.test(a.text) * 0.8))[0];
    return pick.text.replace(/[.,;:]+$/, "").split(/\s+/).slice(0, 7).join(" ");
  }
  function captionFor(c, cues, topicWords) {
    const text = inClip(cues, c).map((q) => q.text).join(" ");
    const freq = {}; for (const w of words(text)) if (!STOP.has(w)) freq[w] = (freq[w] || 0) + 1;
    const top = Object.entries(freq).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([w]) => "#" + w.replace(/'/g, ""));
    const tags = [...new Set([...top, ...topicWords, "#shorts", "#reels", "#viral"])].slice(0, 6);
    const hook = c.hook || (text.split(/\s+/).slice(0, 8).join(" "));
    return { caption: `${hook.charAt(0).toUpperCase() + hook.slice(1)}${/[?!.]$/.test(hook) ? "" : "…"} Watch till the end 👀`, hashtags: tags };
  }
  function qc(c, cues, o) {
    const issues = []; const d = c.end - c.start;
    if (d < o.min - 0.5 || d > o.max + 0.5) issues.push(`length ${Math.round(d)} s is outside ${o.min}–${o.max} s`);
    if (!c.hook) issues.push("no hook title");
    if (cues.length) { const first = inClip(cues, c)[0]; if (first && first.start < c.start - 0.3) issues.push("starts mid-sentence"); const ln = inClip(cues, c); if (ln.length && !sentenceEnd(ln[ln.length - 1].text)) issues.push("may end mid-thought");
      const spoken = ln.reduce((a, q) => a + (Math.min(q.end, c.end) - Math.max(q.start, c.start)), 0); if (spoken / d < 0.45) issues.push("long quiet parts"); }
    return { ok: !issues.length, issues };
  }

  // Run the offline team over every clip. Returns new clips + the style.
  function offline(clips, cues, o) {
    const all = cues.map((q) => q.text).join(" "); const freq = {}; for (const w of words(all)) if (!STOP.has(w)) freq[w] = (freq[w] || 0) + 1;
    const topic = Object.entries(freq).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([w]) => "#" + w.replace(/'/g, ""));
    const out = clips.map((c) => {
      let x = trim(c, cues, o);
      if (!c.hookEdited) x.hook = hookFor(x, cues) || x.hook || "";
      Object.assign(x, captionFor(x, cues, topic));
      x.qc = qc(x, cues, o); return x;
    });
    return { clips: out, style: { ...(STYLES[o.ctype] || STYLES.auto) } };
  }

  // One AI call for all clips: hooks, captions, hashtags.
  function aiRequest(clips, cues, o, focus) {
    const items = clips.map((c, i) => `#${i} [${c.start.toFixed(1)}-${c.end.toFixed(1)} s] ${inClip(cues, c).map((q) => q.text).join(" ").slice(0, 1200)}`).join("\n\n");
    return { sys: "You are the edit team of a short-form video studio: a hook writer and a caption writer. Write for Reels, Shorts and TikTok. Be specific to each clip's words; no clickbait lies; original wording; same language as the transcript.",
      text: `${focus ? "Owner's focus: " + focus + "\n\n" : ""}For each clip below write: hook (max 7 words, shown on screen for the first 3 seconds), caption (one or two short sentences) and 5 hashtags.\nAnswer with ONE json code block: {"clips":[{"i":0,"hook":"","caption":"","hashtags":["#..."]}]}\n\n${items}` };
  }
  function applyAi(clips, text) {
    const m = String(text).match(/```(?:json)?\s*([\s\S]*?)```/); const j = JSON.parse(m ? m[1] : (String(text).match(/\{[\s\S]*\}/) || [])[0]);
    const by = new Map((j.clips || []).map((x) => [Number(x.i), x]));
    let n = 0; const out = clips.map((c, i) => { const x = by.get(i); if (!x) return c; n++;
      return { ...c, hook: c.hookEdited ? c.hook : String(x.hook || c.hook || "").slice(0, 60), caption: String(x.caption || c.caption || "").slice(0, 300), hashtags: (Array.isArray(x.hashtags) ? x.hashtags : c.hashtags || []).map((h) => "#" + String(h).replace(/^#+/, "").replace(/\s+/g, "")).slice(0, 6) }; });
    if (!n) throw new Error("The AI didn't return hooks for these clips.");
    return out;
  }
  window.MXEdit = { AGENTS, STYLES, offline, aiRequest, applyAi, qc };
})();
