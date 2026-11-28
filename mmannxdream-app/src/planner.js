// MXPlanner: the built-in planner. Works offline with no AI and no key: it turns the idea and the video settings
// into a production plan (beats, timings, shot list, prompts, voice and music brief, QC checklist) and a tvf script JSON.
// The words are templates. For a written script, connect a free AI key; the structure and timings are the same.
(function () {
  const HOOKS = [
    ["curiosity_gap", (t) => `Nobody tells you this about ${t}…`],
    ["bold_statement", (t) => `${cap(t)} changes everything. Here's why.`],
    ["pattern_interrupt", (t) => `Stop. Look at this ${t}.`],
    ["negative_hook", (t) => `Don't try ${t} until you see this.`],
    ["social_proof", (t) => `Everyone is talking about ${t}. Here's the truth.`],
    ["before_after", (t) => `Before and after ${t}: watch the difference.`],
  ];
  const KIDS_HOOKS = [
    ["curiosity_gap", (t) => `Shh… can you guess what happens in ${t}?`],
    ["pattern_interrupt", (t) => `Snuggle in. Tonight's story is ${t}.`],
    ["bold_statement", (t) => `Once upon a time, there was ${t}.`],
  ];
  const STYLE = {
    "Cinematic": { pal: ["#0B0F1A", "#1F3A5F", "#C9A227", "#E8E2D0"], light: "golden-hour rim light, soft haze", cam: "slow dolly-in, 35mm anamorphic", voice: "deep, warm narrator", wpm: 145, music: "orchestral pulse, 90 BPM, builds to a swell" },
    "Calm kids bedtime": { pal: ["#1B1F3B", "#5B5F97", "#FFC15E", "#F4E9D8"], light: "soft moonlight, warm night-light glow", cam: "gentle slow pan, wide and medium shots", voice: "soft, slow, smiling storyteller", wpm: 115, music: "lullaby music box and soft pads, 60 BPM, no sudden sounds" },
    "Cartoon": { pal: ["#FF6B6B", "#FFD93D", "#6BCB77", "#4D96FF"], light: "bright flat lighting", cam: "bouncy zooms, eye-level shots", voice: "upbeat, playful", wpm: 160, music: "ukulele and claps, 120 BPM" },
    "Anime": { pal: ["#14102B", "#7B5CFF", "#3FE0FF", "#F2F0FF"], light: "neon rim light, lens flares", cam: "dynamic push-ins, speed lines, low angles", voice: "energetic, dramatic", wpm: 155, music: "synth rock, 130 BPM" },
    "Documentary": { pal: ["#1E1E1E", "#5C5346", "#B08D57", "#EDE6DA"], light: "natural daylight", cam: "handheld observational, slow pans", voice: "calm, authoritative", wpm: 140, music: "ambient piano, 80 BPM" },
    "Product ad": { pal: ["#0E0E10", "#FFFFFF", "#00C2A8", "#FF5A5F"], light: "clean studio softbox, glossy highlights", cam: "macro close-ups, 360° turntable, quick cuts", voice: "confident, friendly", wpm: 165, music: "punchy pop beat, 115 BPM" },
    "Explainer": { pal: ["#0F172A", "#38BDF8", "#FACC15", "#F8FAFC"], light: "even, bright", cam: "locked-off frames with motion graphics", voice: "clear, friendly teacher", wpm: 150, music: "light electronic, 100 BPM" },
    "Faceless voiceover": { pal: ["#0A0A0A", "#262626", "#E11D48", "#FAFAFA"], light: "moody contrast", cam: "B-roll montage, slow zooms", voice: "intriguing storyteller", wpm: 150, music: "dark ambient pulse, 95 BPM" },
  };
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const fmt = (s) => { s = Math.round(s); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60; return (h ? h + ":" + String(m).padStart(2, "0") : m) + ":" + String(x).padStart(2, "0"); };
  const topicOf = (p) => { const t = (p || "").replace(/\s+/g, " ").trim().replace(/^(make|create|generate|write|produce)\s+(me\s+)?(a|an)?\s*/i, "").split(/[.!?\n]/)[0];
    return (t.length > 80 ? t.slice(0, 80).replace(/\s+\S*$/, "") : t) || "this idea"; };

  // Beats for a video of `sec` seconds: hook, setup, main beats, payoff, CTA.
  function beats(sec, kids) {
    if (sec >= 600) return null; // long videos use chapters
    const hook = Math.min(3, Math.max(1.5, sec * 0.08)), cta = sec >= 20 ? Math.min(5, sec * 0.1) : 0, payoff = Math.min(6, sec * 0.15);
    const body = sec - hook - cta - payoff; const n = Math.max(1, Math.min(8, Math.round(body / (kids ? 10 : 7))));
    const out = [{ role: "hook", a: 0, b: hook }]; let t = hook;
    out.push({ role: "setup", a: t, b: t + body / (n + 1) }); t += body / (n + 1);
    for (let i = 0; i < n; i++) { out.push({ role: n === 1 ? "main" : `beat ${i + 1}`, a: t, b: t + body / (n + 1) }); t += body / (n + 1); }
    out.push({ role: kids ? "gentle ending" : "payoff", a: t, b: t + payoff }); t += payoff;
    if (cta) out.push({ role: kids ? "goodnight" : "cta", a: t, b: sec });
    return out.map((x) => ({ ...x, a: Math.round(x.a * 10) / 10, b: Math.round(x.b * 10) / 10 }));
  }
  function chapters(sec) {
    const n = Math.max(3, Math.min(40, Math.round(sec / 240))); const each = sec / n; const out = [];
    for (let i = 0; i < n; i++) out.push({ a: Math.round(i * each), b: Math.round((i + 1) * each), title: i === 0 ? "Cold open and promise" : i === n - 1 ? "Payoff, recap and next video" : `Part ${i}: key point ${i}` });
    return out;
  }
  const line = (role, topic, kids) => ({
    hook: null, setup: kids ? `Meet our little hero and the cozy world of ${topic}.` : `Here's the situation with ${topic}, in one sentence.`,
    main: kids ? `Something gentle and magical happens.` : `The key point about ${topic}, shown, not told.`,
    payoff: `The payoff: the answer, result or twist about ${topic}.`, "gentle ending": "Everything is calm again, and our hero feels safe and sleepy.",
    cta: "Follow for part two, and tell me what you'd add.", goodnight: "Goodnight, little one. Sweet dreams.",
  }[role] ?? (kids ? `A soft, simple moment in the story (${role}).` : `Point ${role.replace("beat ", "")}: one concrete example about ${topic}.`));

  function plan(opts, idea, supreme) {
    const st = STYLE[opts.style] || STYLE.Cinematic; const topic = topicOf(idea); const kids = /kids/i.test(opts.style) || opts.type === "kids";
    const N = Math.max(1, Math.min(50, +opts.count || 1)); const sec = Math.max(5, +opts.seconds || 30); const long = sec >= 600;
    const hooks = kids ? KIDS_HOOKS : HOOKS; const words = Math.round(st.wpm * sec / 60);
    const vids = Array.from({ length: N }, (_, i) => { const [formula, fn] = hooks[i % hooks.length]; return { i, id: String.fromCharCode(65 + (i % 26)) + (i >= 26 ? Math.floor(i / 26) : ""), formula, hook: fn(topic), b: beats(sec, kids), ch: long ? chapters(sec) : null }; });
    const note = "_Built-in planner: structure, timings and prompts are ready to use; the narration lines are templates. Pick a free AI model in the model picker for a fully written script._";
    const out = {};
    out.brief = `${note}\n\n**Working title:** ${cap(topic)}\n**Format:** ${N} × ${opts.typeName}, ${long ? fmt(sec) + " each" : sec + " s each"}, ${opts.aspect}, ${opts.res}\n**Style:** ${opts.style} · **Language:** ${opts.lang}\n**Audience:** ${kids ? "children 2–6 and their parents (Made for Kids, calm, no scary moments)" : "people interested in " + topic}\n**Goal:** ${opts.type === "ad" ? "make viewers want the product and tap the link" : kids ? "a calm, sleepy, happy ending" : "watch to the end, then follow"}\n**Tone:** ${st.voice}\n**Word budget:** about ${words} spoken words per video at ${st.wpm} words a minute\n\n**Orders from ${supreme}:**\n- Script: hook in the first ${long ? "15 seconds" : "2 seconds"}, one idea per beat, payoff before the end.\n- Prompts and visuals: keep the same palette and characters in every shot.\n- Edit: cut every 2–4 s${kids ? " (slower for kids: 4–6 s)" : ""}; captions on.\n- Voice: ${st.voice}, ${st.wpm} wpm.\n- QC: check the length, the rights and the hook.`;
    out.script = vids.map((v) => {
      if (v.ch) return `### Video ${v.i + 1} (${v.formula.replace("_", " ")})\n**Hook (0:00–0:15):** "${v.hook}"\n\n| Chapter | Time | What happens |\n|---|---|---|\n` + v.ch.map((c, k) => `| ${k + 1}. ${c.title} | ${fmt(c.a)}–${fmt(c.b)} | ${k === 0 ? "Hook, then promise what the viewer will get." : k === v.ch.length - 1 ? "Deliver the payoff, recap in 3 points, point to the next video." : "Explain one point with a story or example, then a mini-hook into the next chapter."} |`).join("\n");
      return `### Video ${v.i + 1} (${v.formula.replace("_", " ")})\n| Time | Beat | Narration | On-screen text |\n|---|---|---|---|\n` + v.b.map((b) => `| ${b.a}–${b.b}s | ${b.role} | ${b.role === "hook" ? v.hook : line(b.role, topic, kids)} | ${b.role === "hook" ? v.hook.split(" ").slice(0, 5).join(" ") : b.role === "cta" ? "Follow for more" : ""} |`).join("\n");
    }).join("\n\n");
    const scenes = (v) => v.ch ? v.ch.map((c) => ({ a: c.a, b: c.b, role: c.title })) : v.b.map((b) => ({ a: b.a, b: b.b, role: b.role }));
    out.prompts = vids.slice(0, 5).map((v) => `### Video ${v.i + 1}\n` + scenes(v).map((s, k) => `${k + 1}. **${s.role}** (${Math.round(s.b - s.a)} s): ${opts.style.toLowerCase()} shot about ${topic}, ${s.role === "hook" ? "striking opening image, subject centre frame" : "subject in action"}, ${st.cam}, ${st.light}, palette ${st.pal.slice(0, 3).join(" ")}, ${opts.aspect}, ${opts.res}.\n   _Negative:_ text artefacts, extra fingers, logos, watermarks${kids ? ", anything scary" : ""}.`).join("\n")).join("\n\n") + (N > 5 ? `\n\n_Videos 6–${N} follow the same pattern with their own hook._` : "");
    out.visuals = `**Palette:** ${st.pal.join(" · ")}\n**Lighting:** ${st.light}\n**Camera:** ${st.cam}\n**Character/style sheet:** same main subject, outfit and colours in every shot; ${kids ? "round, soft shapes; big friendly eyes" : "clean, uncluttered backgrounds"}.\n\n**Key-frame image prompts**\n- Opening frame: ${topic}, ${opts.style.toLowerCase()}, ${st.light}, ${opts.aspect}\n- Middle frame: close-up detail of ${topic}, shallow depth of field\n- Final frame: wide shot, calm resolution, space for text\n\n**Thumbnails**\n1. Big face or subject close-up, headline: "${cap(topic.split(" ").slice(0, 3).join(" "))}"\n2. Before/after split, headline: "${kids ? "Sleepy time!" : "Watch this"}"`;
    out.edit = vids.slice(0, 3).map((v) => `### Video ${v.i + 1}\n| In | Out | Shot | Transition |\n|---|---|---|---|\n` + scenes(v).map((s, k) => `| ${fmt(s.a)} | ${fmt(s.b)} | ${s.role} | ${k === 0 ? "cold start" : kids ? "slow cross-fade" : k % 2 ? "jump cut" : "whip pan"} |`).join("\n")).join("\n\n") +
      `\n\n**Captions:** ${opts.aspect === "9:16" ? "big centred words, 2–3 per line, safe zone 250 px from the bottom" : "lower-third subtitles"}\n**Pacing:** cut every ${kids ? "4–6" : "2–4"} s, keep a visual change at least every 3 s.\n**Export:** ${opts.aspect} ${opts.res}, 30 fps, H.264 MP4, loudness −14 LUFS.`;
    out.voice = `**Voice:** ${st.voice}, ${st.wpm} words a minute (about ${words} words per video)\n**Delivery:** pause 0.3 s after the hook; smile on the CTA${kids ? "; whisper the last line" : ""}.\n**Music:** ${st.music}. Royalty-free or your own only.\n**Sound effects:** whoosh on cuts in the first 5 s, soft ding on key text${kids ? ", gentle chimes, no loud sounds" : ""}.\n**Mix:** voice −6 dB, music −20 dB under voice, duck on every line.`;
    const json = { product: { product_name: cap(topic).slice(0, 60), category: opts.typeName }, seo: { caption: `${cap(topic)} ${kids ? "🌙" : "👀"}`, hashtags: kids ? ["#bedtimestory", "#kids", "#sleep"] : ["#fyp", "#viral", "#" + topic.split(" ")[0].replace(/[^\w]/g, "").toLowerCase() || "#video"] },
      variations: vids.map((v) => ({ variation_id: v.id, title: `Video ${v.i + 1}`, hook_formula: v.formula,
        segments: (v.ch ? [{ a: 0, b: 15, role: "hook" }, ...v.ch.map((c) => ({ a: c.a === 0 ? 15 : c.a, b: c.b, role: "main" }))] : v.b).map((s, k) => ({ start_sec: s.a, end_sec: s.b,
          segment_role: s.role === "hook" ? "hook" : s.role === "cta" || s.role === "goodnight" ? "cta" : "solution", narration: s.role === "hook" ? v.hook : line(s.role, topic, kids),
          visual_type: "ai_generated", kling_prompt: `${opts.style.toLowerCase()} shot about ${topic}, ${st.cam}, ${st.light}`, on_screen_text: k === 0 ? v.hook.split(" ").slice(0, 5).join(" ") : "", sfx_type: k === 0 ? (kids ? "magical_chime" : "whoosh") : "none" })) })) };
    out.qc = `**Checklist**\n- [ ] Hook lands in the first ${long ? "15" : "2"} seconds\n- [ ] Each video is ${long ? fmt(sec) : sec + " s"} (±10%)\n- [ ] Same palette and characters in every shot\n- [ ] Captions inside the ${opts.aspect} safe zone\n- [ ] Music and visuals are original or licensed\n${kids ? "- [ ] Made for Kids: calm, no scary or loud moments\n" : ""}- [ ] Narration replaced with your own words (built-in planner uses templates)\n\n**Readiness:** structure ready; script needs writing.\n\n\`\`\`json\n${JSON.stringify(json, null, 2)}\n\`\`\``;
    return out;
  }
  window.MXPlanner = { plan, fmt };
})();
