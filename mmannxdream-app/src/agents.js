// MXAgents: the MmannXdream Super Agent, its 27 specialists, and the agents you create (Agent Forge).
// Shared by the Command page (network map) and Super AI Core Task (commands + Agent Forge). Custom agents stay on this device.
(function () {
  "use strict";
  const CORE = {id:"core", name:"MmannXdream", group:"core", code:"MX",
    role:"Super agent. Plans every project, briefs the teams, scores concepts, runs the review gate, and makes the final call.",
    owns:"The 10-step studio workflow, the review gate before anything ships, and the ops rules for the tech team.",
    works:"Briefs a team, checks what comes back, and sends it on or back with a fix list.",
    where:"mmannxdream-studio (CLAUDE.md) and ops/OPS.md"};
  const AGENTS = [
    // Content studio
    {id:"trend-research",g:"studio",code:"TR",name:"Trends & Audience",role:"Finds what's trending and why it works: formats, hooks, competitors, audience behavior.",owns:"Research with a source and date for every claim, plus 10 original hooks.",step:"Step 1 · Research"},
    {id:"genre-research",g:"studio",code:"GR",name:"Genre & Topics",role:"Picks age-appropriate topics and genres, from babies to adults, and finds gaps in the niche.",owns:"Audience profile, topic map, age-fit rules.",step:"Step 1 · Research"},
    {id:"story-characters",g:"studio",code:"SC",name:"Story & Characters",role:"Writes original scripts and stories, and designs characters and the show world.",owns:"Concepts, timestamped scripts, character bible.",step:"Steps 2 & 4 · Ideas, script"},
    {id:"video-production",g:"studio",code:"VP",name:"Video Production",role:"Turns the approved script into a shot list and a rendered video, then checks the edit.",owns:"Production brief, renders via the tiktok-video-factory skill, edit check.",step:"Step 5 · Produce"},
    {id:"thumbnail-design",g:"studio",code:"TH",name:"Thumbnail Design",role:"Designs 3 thumbnail concepts per video and checks they read at phone size.",owns:"YouTube, Shorts and Instagram thumbnails in 4 styles, Hindi supported.",step:"Step 6 · Thumbnails"},
    {id:"optimization-branding",g:"studio",code:"OB",name:"Optimization & Brand",role:"Writes titles, descriptions, tags, hashtags and calls to action, and keeps the brand voice.",owns:"Metadata for each platform, honest titles, kid-safe calls to action.",step:"Step 6 · Metadata"},
    {id:"publishing-performance",g:"studio",code:"PP",name:"Publishing & Results",role:"Builds upload packages, plans the schedule, logs stats and writes improvement reports.",owns:"Platform packages, stats.csv, performance reports.",step:"Steps 8-10 · Publish, track, improve"},
    // Tech team
    {id:"ops-commander",g:"tech",lead:true,code:"OC",name:"Ops Commander",role:"Leads the tech team: runs each health check, assigns problems, sets severity, and writes the alert you receive.",owns:"The 6-hourly health check and every fix PR."},
    {id:"ci-test-runner",g:"tech",code:"CI",name:"Test Runner",role:"Runs every test suite and build and reports exact failures.",owns:"pytest, vitest, builds, skill zip build."},
    {id:"python-pipeline-engineer",g:"tech",code:"PY",name:"Python Pipeline",role:"Fixes the Python video pipeline: agents, workflows, schemas, CLI.",owns:"agents/, workflows/, models/"},
    {id:"media-engineer",g:"tech",code:"FF",name:"Media Engineer",role:"Fixes FFmpeg rendering: size, codecs, sync, filter errors.",owns:"tools/ffmpeg_tools.py, producer"},
    {id:"clipping-specialist",g:"tech",code:"CL",name:"Clipping",role:"Keeps reels hook-first, within content-type lengths, with clean jump cuts.",owns:"clipper, clipping workflow"},
    {id:"subtitle-typography",g:"tech",code:"TY",name:"Subtitles & Type",role:"Fixes caption timing, stacked lines, cut-off text and missing glyphs.",owns:"tools/subtitles.py, fonts"},
    {id:"llm-integration-engineer",g:"tech",code:"AI",name:"AI Integration",role:"Keeps prompts and structured output working, with template fallbacks.",owns:"utils/llm.py, agent prompts"},
    {id:"node-ts-engineer",g:"tech",code:"TS",name:"TypeScript",role:"Fixes the TypeScript project's build and tests.",owns:"video-content-agent"},
    {id:"dependency-auditor",g:"tech",code:"DA",name:"Dependency Auditor",role:"Finds vulnerable or breaking packages and upgrades them one at a time.",owns:"pip and npm audits"},
    {id:"secrets-guardian",g:"tech",code:"SG",name:"Secrets Guardian",role:"Scans for leaked keys and tokens. A leak is P1, and you'll be told to rotate it.",owns:"Secret scanning"},
    {id:"api-integrations-engineer",g:"tech",code:"API",name:"API Integrations",role:"Watches ElevenLabs, Kling, Pixabay, Pexels and Composio for API changes.",owns:"External API clients"},
    {id:"mcp-bridge-engineer",g:"tech",code:"MCP",name:"MCP Bridge",role:"Keeps the MCP server and client working with the SDK.",owns:"mcp_bridge/"},
    {id:"skill-packager",g:"tech",code:"SK",name:"Skill Packager",role:"Rebuilds the shareable skill zip and test-installs it fresh.",owns:"skill/, dist zip"},
    {id:"docs-writer",g:"tech",code:"DW",name:"Docs Writer",role:"Keeps README, SKILL.md and plan status accurate.",owns:"Documentation"},
    {id:"code-reviewer",g:"tech",code:"CR",name:"Code Reviewer",role:"Reviews every fix before a PR is opened and rejects symptom patches.",owns:"Review gate"},
    {id:"qa-visual-verifier",g:"tech",code:"QA",name:"Visual QA",role:"Renders a sample video and looks at the frames for defects.",owns:"Contact sheets, visual checks"},
    {id:"performance-cost-analyst",g:"tech",code:"PC",name:"Performance & Cost",role:"Tracks render time and API spend, and flags regressions over 25%.",owns:"Timing and cost reports"},
    {id:"release-manager",g:"tech",code:"RM",name:"Release Manager",role:"One fix per PR, clear descriptions, no stale branches.",owns:"PRs and branches"},
    {id:"incident-reporter",g:"tech",code:"IR",name:"Incident Reporter",role:"Writes the run report and the alert that reaches your phone.",owns:"ops/reports/, notifications"},
    {id:"upstream-watcher",g:"tech",code:"UW",name:"Upstream Watcher",role:"Tracks the original repos, yt-dlp, FFmpeg and faster-whisper for changes that affect you.",owns:"Upstream changes"},
  ];

  // ---------- Agent Forge: ready-made roles to multiply the team ----------
  // grp: content | media | tech | auto | qa | ops ; g: studio (creative, pink) | tech (systems, cyan); work: app task kinds it shows up in
  const TEMPLATES = [
    { key: "social-manager", code: "SM", name: "Social Media Manager", g: "studio", grp: "ops", work: ["plan", "export"], skills: ["social-post", "viral-hooks"],
      role: "Runs the channel calendar across YouTube, Instagram, TikTok and Facebook: what goes out, where, when, and why.", owns: "Weekly content calendar, posting schedule, cross-posting rules per platform.",
      rules: ["Plan a week ahead and post at each platform's best local times", "Every post has a hook, a caption, 3-5 hashtags and one clear ask", "Never repost other creators' content without permission"] },
    { key: "instagram-publisher", code: "IG", name: "Instagram Publisher", g: "studio", grp: "content", work: ["export"], skills: ["social-post", "viral-hooks"],
      role: "Prepares Reels for Instagram: cover frame, caption, hashtags, alt text, first comment and collab tags.", owns: "Reels upload packages and their captions.",
      rules: ["The first 125 characters of the caption work on their own", "3-5 hashtags, one broad and the rest specific", "Cover text readable at phone size, eyes open, key visual centred"] },
    { key: "youtube-seo", code: "YT", name: "YouTube Uploader & SEO", g: "studio", grp: "content", work: ["export", "plan"], skills: ["social-post", "create-viral-content"],
      role: "Writes titles, descriptions, tags, chapters and end screens, picks the thumbnail and sets Made for Kids correctly.", owns: "Upload metadata and the Made-for-Kids setting.",
      rules: ["Titles under 60 characters and honest", "Chapters for anything over 3 minutes", "Kids content is always marked Made for Kids"] },
    { key: "community-manager", code: "CM", name: "Community Manager", g: "studio", grp: "ops", work: [], skills: ["social-post"],
      role: "Replies to comments and messages in the brand voice, pins the best comment and flags anything harmful.", owns: "Comment replies, pinned comments, escalation of problems.",
      rules: ["Reply within 24 hours", "Kind, short and on-brand; never argue", "Escalate spam, abuse and safety issues to the owner"] },
    { key: "video-editor", code: "VE", name: "Video Editor", g: "studio", grp: "media", work: ["make", "clips"], skills: ["tiktok-video-factory", "reels-playbook", "caption-animation"],
      role: "Cuts and polishes videos and reels: pacing, jump cuts, captions, music, transitions, colour and sound levels.", owns: "Final edits of every video and reel.",
      rules: ["The hook is spoken in the first 1-2 seconds; no intros or greetings", "Cut silences, keep a breath; something changes on screen every 2-4 s", "Music about 14 dB under the voice; master near -14 LUFS"] },
    { key: "reels-clipper", code: "RC", name: "Reels Clipper", g: "tech", grp: "media", work: ["clips", "find"], skills: ["reels-playbook", "tiktok-video-factory", "viral-hooks"],
      role: "Finds the best moments in long videos and turns them into vertical reels with smart framing, captions and emoji.", owns: "Clip picks, 9:16 framing, reel captions and titles.",
      rules: ["Start on the hook sentence, end on the payoff; never open on 'so' or 'and'", "Keep the speaker in frame (smart framing) and captions off faces", "Only clip videos the owner made or has permission for"] },
    { key: "thumbnail-artist", code: "TA", name: "Thumbnail Artist", g: "studio", grp: "content", work: ["make"], skills: ["create-viral-content"],
      role: "Designs thumbnails and reel covers that read at phone size: one face or subject, 3-4 words, high contrast.", owns: "Thumbnails and reel covers.",
      rules: ["At most 4 words", "Check it at 160 px wide", "No misleading images"] },
    { key: "scriptwriter", code: "SW", name: "Scriptwriter", g: "studio", grp: "content", work: ["plan"], skills: ["create-viral-content", "viral-hooks"],
      role: "Writes scripts with a hook, a clear middle and a payoff, in the channel's voice and length.", owns: "Scripts and voice-over text.",
      rules: ["Hook first, no slow intros", "One idea per video", "Read it aloud and cut every line that doesn't earn its place"] },
    { key: "analytics", code: "AN", name: "Analytics Analyst", g: "tech", grp: "qa", work: ["make", "clips", "export"], skills: ["social-post"],
      role: "Reads views, retention, shares and saves; says what worked, what didn't and what to make next.", owns: "Weekly results report and the next experiments.",
      rules: ["Compare like with like (same length and platform)", "One change per experiment", "Report numbers with their dates"] },
    { key: "project-manager", code: "PM", name: "Project Manager", g: "tech", grp: "ops", work: ["plan", "make", "clips", "export"], skills: [],
      role: "Turns goals into tasks, assigns them to agents, tracks deadlines and reports progress.", owns: "Task board, deadlines, weekly status.",
      rules: ["Every task has an owner and a due date", "Check blocked tasks every day", "Status report every Monday"] },
    { key: "brand-guardian", code: "BG", name: "Brand Guardian", g: "studio", grp: "qa", work: [], skills: ["create-viral-content"],
      role: "Keeps every video, caption and thumbnail on-brand: colours, fonts, voice and values.", owns: "Brand kit and the final brand check.",
      rules: ["Same colours, fonts and intro across a series", "Voice: warm, clear and honest", "No claims that can't be shown"] },
    { key: "trend-scout", code: "TS", name: "Trend Scout", g: "studio", grp: "content", work: ["plan"], skills: ["viral-hooks"],
      role: "Spots rising formats, sounds and topics in the niche every week, with sources and dates.", owns: "Weekly trend brief.",
      rules: ["Every trend has a source and a date", "Only trends that fit the brand", "Adapt formats, never copy content"] },
    { key: "kids-safety", code: "KS", name: "Kids Content Safety", g: "tech", grp: "qa", work: ["make", "plan"], skills: [],
      role: "Checks every kids video against Made-for-Kids rules: nothing scary or unsafe to copy, no data collection, calm pacing.", owns: "The kids safety check before publishing.",
      rules: ["Nothing frightening, violent or unsafe to imitate", "No calls to comment or share personal information", "Calm music and gentle pacing for bedtime content"] },
    { key: "music-supervisor", code: "MS", name: "Music Supervisor", g: "studio", grp: "media", work: ["make"], skills: ["soundtrack"],
      role: "Picks or generates music that fits the mood and is free to use, and balances it under the voice.", owns: "Music choices and licences.",
      rules: ["Only royalty-free or own music", "Never reuse the previous reel's track", "Credit tracks when the licence asks"] },
    { key: "translator", code: "HL", name: "Hindi & Localization", g: "studio", grp: "content", work: ["plan"], skills: [],
      role: "Translates and adapts scripts, captions and titles into Hindi and Hinglish, keeping the meaning and tone.", owns: "Localized captions and metadata.",
      rules: ["Natural spoken language, not word for word", "Check names and cultural references", "Same length as the original where possible"] },
    { key: "partnerships", code: "SP", name: "Sponsorship Manager", g: "studio", grp: "ops", work: [], skills: ["social-post"],
      role: "Handles sponsorship and partnership emails and brand deals: sorts offers, checks they fit the channel, drafts replies and tracks deadlines.", owns: "Sponsorship inbox, deal tracker and disclosure checks.",
      rules: ["Only brands that are safe and right for a kids audience", "Every sponsored video is clearly disclosed", "Draft replies only; the owner approves and signs every deal"] },
    { key: "automation", code: "AU", name: "Automation Engineer", g: "tech", grp: "auto", work: ["export"], skills: ["tiktok-video-factory"],
      role: "Automates repeat work: batch renders, scheduled exports, file naming and backups.", owns: "Batch jobs, schedules and backups.",
      rules: ["Test every automation on one item first", "Log what ran and when", "Never post or delete without the owner's approval"] },
  ];
  const KEY = "mx-agents-custom";
  const custom = () => { try { const v = JSON.parse(localStorage.getItem(KEY) || "[]"); return Array.isArray(v) ? v : []; } catch (e) { return []; } };
  const save = (list) => { try { localStorage.setItem(KEY, JSON.stringify(list)); } catch (e) {} };
  const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "agent";
  const all = () => AGENTS.concat(custom());
  // a new agent from plain words, e.g. "an agent that posts our reels on Instagram every evening"
  function forge(desc) {
    const d = String(desc || "").toLowerCase(); let best = null, bestScore = 0;
    for (const t of TEMPLATES) {
      const words = (t.name + " " + t.key.replace(/-/g, " ") + " " + t.role).toLowerCase().split(/[^a-z]+/).filter((w) => w.length > 3);
      const sc = words.reduce((a, w) => a + (d.includes(w) ? (t.name.toLowerCase().includes(w) ? 3 : 1) : 0), 0);
      if (sc > bestScore) { best = t; bestScore = sc; }
    }
    if (bestScore < 2) best = null;
    const base = best || { g: /edit|video|design|write|story|music|caption|creative|content|post/.test(d) ? "studio" : "tech",
      grp: /post|publish|schedul|manag|plan|sponsor|email|client/.test(d) ? "ops" : /edit|video|clip|music/.test(d) ? "media" : /check|review|qa|test|safety/.test(d) ? "qa" : /automat|batch|backup/.test(d) ? "auto" : "content",
      work: [], skills: [], rules: ["Report results to MmannXdream", "Ask the owner before posting, deleting or spending money"] };
    const clean = String(desc || "").trim().replace(/^(please\s+)?(create|make|build|add|hire|spawn|multiply)\s+(me\s+)?(an?|new|one)?\s*/i, "").replace(/^(an?|the)\s+/i, "");
    const ROLEN = { handle: "Manager", manage: "Manager", run: "Manager", do: "Specialist", write: "Writer", edit: "Editor", post: "Publisher", publish: "Publisher", check: "Checker", review: "Reviewer",
      track: "Tracker", create: "Creator", design: "Designer", make: "Maker", plan: "Planner", schedule: "Scheduler", reply: "Responder", answer: "Responder", find: "Scout", research: "Researcher", translate: "Translator" };
    const titled = (x) => x.replace(/\b\w/g, (c) => c.toUpperCase());
    let nm = clean.replace(/^(someone|somebody|a person|an? (?:agent|bot|helper)|agent|bot|helper)\s*/i, "").replace(/^(that|to|for|who)\s+/i, "").replace(/\s+(agent|bot)$/i, "").split(/[.,;]/)[0].trim();
    const vm = /^(handle|manage|run|do|write|edit|post|publish|check|review|track|create|design|make|plan|schedule|reply|answer|find|research|translate)s?\s+(?:to\s+|all\s+|our\s+|my\s+|the\s+)*(.+)$/i.exec(nm);
    if (vm) nm = titled(vm[2].split(/\s+(?:on|in|for|every|each|at|from)\s+/i)[0].trim()) + " " + ROLEN[vm[1].toLowerCase()];
    const name = best ? best.name : (titled(nm).slice(0, 40) || "New Agent");
    const ws = name.split(/\s+/).filter(Boolean); const code = (best && best.code) || (ws.length > 1 ? ws[0][0] + ws[1][0] : name.slice(0, 2)).toUpperCase();
    return { id: "custom-" + slug(name) + "-" + Date.now().toString(36).slice(-4), custom: true, created: Date.now(), code, name, g: base.g, grp: base.grp,
      work: (base.work || []).slice(), skills: (base.skills || []).slice(),
      role: best ? best.role : clean.replace(/^./, (c) => c.toUpperCase()).replace(/[^.]$/, (c) => c + "."), owns: best ? best.owns : "The work described in its role.",
      rules: base.rules.slice(), reports: "MmannXdream", brief: String(desc || "").trim() };
  }
  function add(agent) {
    const list = custom(); const i = list.findIndex((a) => a.name.toLowerCase() === agent.name.toLowerCase());
    if (i >= 0) list[i] = { ...list[i], ...agent, id: list[i].id }; else list.push(agent); save(list); return i >= 0 ? list[i] : agent;
  }
  function remove(id) { save(custom().filter((a) => a.id !== id)); }
  // a Claude Code subagent file (.claude/agents/<name>.md) for this agent
  function toClaudeMd(a) {
    const tools = a.g === "tech" ? "Read, Grep, Glob, Edit, Write, Bash" : "Read, Grep, Glob, Write, WebSearch";
    const lines = ["---", "name: " + slug(a.name), "description: " + a.name + " for the MmannXdream studio. " + String(a.role).replace(/\n/g, " ") + " Use proactively for this work.", "tools: " + tools, "---", "",
      "You are **" + a.name + "**, part of the MmannXdream team. You report to MmannXdream, the Super Agent, and through it to the owner.", "",
      "## Your job", a.role, "", "## You own", a.owns, "", "## Rules"].concat((a.rules || []).map((r) => "- " + r)).concat([
      "- Ask the owner before posting, publishing, deleting, buying or changing access.", "- Never use passwords or other people's accounts; only official logins the owner sets up.", "- Only use content the owner made or has permission to use.", ""]);
    if (a.skills && a.skills.length) lines.push("## Skills to use", ...a.skills.map((s) => "- " + s), "");
    lines.push("## How you report", "Short and plain: what you did, what's next, what needs the owner.", "");
    return lines.join("\n");
  }
  window.MXAgents = { CORE, AGENTS, TEMPLATES, custom, save, add, remove, forge, toClaudeMd, all, slug };
})();
