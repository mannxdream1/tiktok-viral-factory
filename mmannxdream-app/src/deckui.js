// MXDeck: the shared design system and shell for the Command Deck and Analytics pages.
// Tokens (8-point spacing, glass panels, luminous borders), the sidebar (a bottom bar on phones), the top status bar with
// the live sweep countdown, and small helpers. Everything renders from data on this device.
(function () {
  "use strict";
  const CSS = `
  :root{color-scheme:dark;
    --bg0:#04030b;--bg1:#0a0820;--bg2:#120c30;--panel:rgba(16,12,40,.66);--panel2:rgba(22,16,54,.78);
    --line:rgba(168,148,255,.18);--line2:rgba(168,148,255,.32);--glow:rgba(120,96,255,.35);
    --ink:#eeeaff;--ink2:#bdb4de;--ink3:#9187b8;
    --cyan:#3fd6f0;--violet:#a585ff;--teal:#2ee6c0;--magenta:#ff74c4;--blue:#6f8bff;
    --good:#3ee08f;--warn:#f2b14a;--bad:#ff6b7f;
    --s1:8px;--s2:16px;--s3:24px;--s4:32px;--s5:40px;--r1:8px;--r2:16px;--r3:24px;
    --display:"Chakra Petch",ui-sans-serif,system-ui,sans-serif;--title:"Cinzel",Georgia,serif;--body:"IBM Plex Sans",ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;--mono:"Share Tech Mono",ui-monospace,"SF Mono",Menlo,monospace;
    --side:232px}
  *{box-sizing:border-box}html,body{margin:0;min-height:100%}
  body{background:var(--bg0);color:var(--ink);font:15px/1.5 var(--body);-webkit-font-smoothing:antialiased;overflow-x:hidden}
  body::before{content:"";position:fixed;inset:0;z-index:-2;background:radial-gradient(1200px 700px at 78% -10%,rgba(120,80,255,.22),transparent 60%),radial-gradient(900px 600px at -10% 110%,rgba(40,200,230,.12),transparent 60%),linear-gradient(180deg,var(--bg1),var(--bg0) 70%)}
  body::after{content:"";position:fixed;inset:0;z-index:-1;pointer-events:none;opacity:.5;background-image:radial-gradient(rgba(255,255,255,.55) 1px,transparent 1.4px),radial-gradient(rgba(165,133,255,.5) 1px,transparent 1.4px);background-size:160px 160px,230px 230px;background-position:0 0,80px 120px;mask-image:linear-gradient(#000,transparent 85%)}
  a{color:inherit}
  :focus-visible{outline:2px solid var(--cyan);outline-offset:2px}
  .sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
  /* shell */
  .dk-top{position:sticky;top:0;z-index:30;display:flex;align-items:center;gap:var(--s2);padding:calc(env(safe-area-inset-top,0px) + 12px) max(var(--s3),env(safe-area-inset-right,0px)) 12px max(var(--s3),env(safe-area-inset-left,0px));
    background:linear-gradient(180deg,rgba(6,4,16,.92),rgba(6,4,16,.72));backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);border-bottom:1px solid var(--line)}
  .dk-brand{display:flex;align-items:center;gap:12px;text-decoration:none;min-width:0}
  .dk-brand .mk{width:32px;height:32px;border-radius:10px;display:grid;place-items:center;background:conic-gradient(from 210deg,var(--violet),var(--cyan),var(--magenta),var(--violet));box-shadow:0 0 18px var(--glow)}
  .dk-brand .mk i{width:22px;height:22px;border-radius:7px;background:var(--bg1);display:grid;place-items:center;font:700 12px var(--title);color:var(--ink)}
  .dk-brand{flex:1 1 auto}.dk-brand>span:last-child{min-width:0}.dk-brand b{display:block;font:700 15px var(--title);letter-spacing:.28em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.dk-stat{flex:0 0 auto}.dk-brand small{display:block;font:11px var(--mono);letter-spacing:.2em;color:var(--ink3)}
  .dk-stat{display:flex;align-items:center;gap:var(--s2);margin-left:auto;font:12px var(--mono);letter-spacing:.12em;color:var(--ink2);white-space:nowrap}
  .dk-stat b{color:var(--ink);font-weight:400}.dk-stat .pill{display:inline-flex;align-items:center;gap:8px;padding:6px 12px;border-radius:999px;border:1px solid var(--line);background:rgba(255,255,255,.03)}
  .dot{width:8px;height:8px;border-radius:50%;background:var(--good);box-shadow:0 0 10px var(--good)}.dot.off{background:var(--warn);box-shadow:0 0 10px var(--warn)}
  .dk-av{width:36px;height:36px;border-radius:50%;border:1px solid var(--line2);background:linear-gradient(135deg,var(--violet),var(--cyan)) center/cover;display:grid;place-items:center;font:700 14px var(--title);color:#0a0820;text-decoration:none;flex:0 0 auto}
  .dk-av.img{color:transparent}
  .dk-wrap{display:grid;grid-template-columns:var(--side) minmax(0,1fr);min-height:calc(100vh - 61px)}
  .dk-side{position:sticky;top:61px;height:calc(100vh - 61px);padding:var(--s3) var(--s2);border-right:1px solid var(--line);display:flex;flex-direction:column;gap:4px;overflow:auto}
  .dk-side h2{margin:var(--s2) 12px var(--s1);font:600 11px var(--mono);letter-spacing:.22em;color:var(--ink3);text-transform:uppercase}
  .dk-side a{display:flex;align-items:center;gap:12px;padding:10px 12px;border-radius:12px;text-decoration:none;color:var(--ink2);font-weight:500;font-size:14px;border:1px solid transparent;transition:background .2s,color .2s,border-color .2s}
  .dk-side a svg{width:20px;height:20px;flex:0 0 auto;fill:none;stroke:currentColor;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}
  .dk-side a:hover{background:rgba(165,133,255,.08);color:var(--ink)}
  .dk-side a[aria-current=page]{color:var(--ink);border-color:var(--line2);background:linear-gradient(90deg,rgba(165,133,255,.22),rgba(63,214,240,.06));box-shadow:inset 3px 0 0 var(--cyan)}
  .dk-side .foot{margin-top:auto;padding:var(--s2) 12px 0;font:11px var(--mono);letter-spacing:.12em;color:var(--ink3)}
  .dk-main{padding:var(--s3) max(var(--s3),env(safe-area-inset-right,0px)) calc(var(--s5) + env(safe-area-inset-bottom,0px)) var(--s3);min-width:0}
  .dk-tabs{display:none}
  /* components */
  .glass{position:relative;border-radius:var(--r3);background:linear-gradient(160deg,rgba(255,255,255,.06),rgba(255,255,255,.015) 40%),var(--panel);border:1px solid var(--line);
    box-shadow:0 1px 0 rgba(255,255,255,.06) inset,0 24px 60px rgba(0,0,0,.35);backdrop-filter:blur(16px) saturate(1.3);-webkit-backdrop-filter:blur(16px) saturate(1.3)}
  .glass.lit::before{content:"";position:absolute;inset:-1px;border-radius:inherit;padding:1px;pointer-events:none;background:linear-gradient(135deg,rgba(63,214,240,.6),rgba(165,133,255,.15) 40%,rgba(255,116,196,.45));-webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);-webkit-mask-composite:xor;mask-composite:exclude}
  .card{padding:var(--s3)}
  .card h3{margin:0;font:600 13px var(--mono);letter-spacing:.18em;text-transform:uppercase;color:var(--ink2);display:flex;align-items:center;gap:var(--s1)}
  .card h3 .ct{margin-left:auto;font:12px var(--body);letter-spacing:0;text-transform:none;color:var(--ink3)}
  .card .sub{margin:4px 0 0;color:var(--ink3);font-size:13px}
  .btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:40px;padding:0 var(--s2);border-radius:12px;border:1px solid var(--line2);background:rgba(255,255,255,.04);color:var(--ink);font:500 14px var(--body);cursor:pointer;text-decoration:none;transition:background .2s,border-color .2s,transform .15s,box-shadow .2s}
  .btn:hover{background:rgba(165,133,255,.14);border-color:rgba(165,133,255,.6)}.btn:active{transform:translateY(1px)}
  .btn.pri{border-color:transparent;background:linear-gradient(135deg,#7d5cff,#3fb8f0);color:#fff;box-shadow:0 8px 24px rgba(90,110,255,.35);font-weight:600}.btn.pri:hover{box-shadow:0 10px 30px rgba(90,140,255,.55)}
  .btn.sm{min-height:32px;padding:0 12px;font-size:13px;border-radius:10px}.btn[disabled]{opacity:.45;cursor:not-allowed;box-shadow:none}
  .btn svg{width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
  .chip{display:inline-flex;align-items:center;gap:6px;padding:6px 12px;border-radius:999px;border:1px solid var(--line);background:rgba(255,255,255,.03);color:var(--ink2);font-size:13px;cursor:pointer}
  .chip[aria-pressed=true]{color:var(--ink);border-color:rgba(63,214,240,.6);background:rgba(63,214,240,.1)}
  .badge{display:inline-flex;align-items:center;gap:6px;font-size:12px;font-weight:600;padding:3px 10px;border-radius:999px;background:rgba(165,133,255,.16);color:#d8ccff;white-space:nowrap}
  .badge.good{background:rgba(62,224,143,.14);color:#8ff0bf}.badge.warn{background:rgba(242,177,74,.14);color:#ffd18a}.badge.bad{background:rgba(255,107,127,.14);color:#ffb1bc}.badge.run{background:rgba(63,214,240,.14);color:#8eeafa}
  .bar{height:6px;border-radius:9px;background:rgba(255,255,255,.08);overflow:hidden}.bar i{display:block;height:100%;border-radius:9px;background:linear-gradient(90deg,var(--violet),var(--cyan));transition:width .4s}
  .empty{padding:var(--s3);text-align:center;color:var(--ink3);font-size:14px;border:1px dashed var(--line);border-radius:var(--r2)}
  .skel{background:linear-gradient(90deg,rgba(255,255,255,.04),rgba(255,255,255,.09),rgba(255,255,255,.04));background-size:200% 100%;border-radius:12px}
  .tip{position:fixed;z-index:60;pointer-events:none;padding:8px 12px;border-radius:10px;background:rgba(10,8,26,.96);border:1px solid var(--line2);font-size:12.5px;box-shadow:0 10px 30px rgba(0,0,0,.5);max-width:260px}
  .tip b{display:block;font-size:13px}.tip .row{display:flex;align-items:center;gap:8px;color:var(--ink2)}.tip .sw{width:10px;height:10px;border-radius:3px}
  input,select,textarea{font:inherit;color:var(--ink)}
  .field{width:100%;min-height:40px;border-radius:12px;border:1px solid var(--line2);background:rgba(6,4,18,.6);padding:8px 12px}
  .field:focus{border-color:var(--cyan);outline:0;box-shadow:0 0 0 3px rgba(63,214,240,.18)}
  @media (prefers-reduced-motion:no-preference){.skel{animation:sk 1.4s linear infinite}@keyframes sk{to{background-position:-200% 0}}}
  @media (max-width:1100px){.dk-stat .hide-md{display:none}}
  @media (max-width:860px){
    :root{--side:0px}.dk-wrap{grid-template-columns:1fr}.dk-side{display:none}
    .dk-main{padding:var(--s2) var(--s2) calc(88px + env(safe-area-inset-bottom,0px))}
    .dk-top{padding-left:var(--s2);padding-right:var(--s2)}.dk-brand small,.dk-stat .hide-sm{display:none}.dk-brand b{font-size:13px;letter-spacing:.2em}
    .dk-tabs{display:flex;position:fixed;z-index:40;left:0;right:0;bottom:0;padding:8px 8px calc(8px + env(safe-area-inset-bottom,0px));justify-content:space-around;background:rgba(6,4,16,.92);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);border-top:1px solid var(--line)}
    .dk-tabs a{flex:1;display:flex;flex-direction:column;align-items:center;gap:2px;padding:6px 0;border-radius:10px;text-decoration:none;color:var(--ink3);font-size:11px}
    .dk-tabs a svg{width:22px;height:22px;fill:none;stroke:currentColor;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}
    .dk-tabs a[aria-current=page]{color:var(--ink);background:rgba(165,133,255,.14)}
    .mx-fab{display:none!important}
  }
  @media (max-width:520px){.dk-stat .pill:not(.keep){display:none}}`;
  const I = {
    deck: '<path d="M4 4h7v7H4zM13 4h7v4h-7zM13 10h7v10h-7zM4 13h7v7H4z"/>',
    image: '<rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="9" cy="10" r="2"/><path d="M21 16l-5-5-9 9"/>',
    video: '<rect x="3" y="5" width="14" height="14" rx="3"/><path d="M17 10l4-2v8l-4-2"/>',
    clip: '<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M8.6 7.6L20 18M8.6 16.4L20 6"/>',
    folder: '<path d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2z"/>',
    download: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>',
    chart: '<path d="M4 20V10M10 20V4M16 20v-7M21 20H3"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z"/>',
    home: '<path d="M3 11l9-7 9 7v9a1 1 0 01-1 1h-5v-6H9v6H4a1 1 0 01-1-1z"/>',
    core: '<circle cx="12" cy="12" r="4"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4M5 5l2.8 2.8M16.2 16.2 19 19M19 5l-2.8 2.8M7.8 16.2 5 19"/>',
    net: '<circle cx="12" cy="12" r="3"/><circle cx="4" cy="5" r="2"/><circle cx="20" cy="5" r="2"/><circle cx="4" cy="19" r="2"/><circle cx="20" cy="19" r="2"/><path d="M6 6.5l3.6 3.6M18 6.5l-3.6 3.6M6 17.5l3.6-3.6M18 17.5l-3.6-3.6"/>',
    bell: '<path d="M6 16V11a6 6 0 0112 0v5l2 2H4z"/><path d="M10 20a2 2 0 004 0"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
    spark: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5L18 18M6 18l2.5-2.5M15.5 8.5L18 6"/>',
  };
  const svg = (n) => `<svg viewBox="0 0 24 24" aria-hidden="true">${I[n] || ""}</svg>`;
  const NAV = [["Command", [["deck.html", "Dashboard", "deck"], ["core.html", "Super AI core", "core"], ["command.html", "Agent command", "net"], ["workspace.html#reels", "Video generation", "video"], ["filters.html", "Image tools", "image"], ["workspace.html#autoclip", "AI clipping", "clip"]]],
    ["Library", [["library.html", "Projects", "folder"], ["downloads.html", "Downloads", "download"], ["analytics.html", "Analytics", "chart"]]],
    ["You", [["index.html#profile", "Profile", "user"], ["connectors.html", "Settings & AI keys", "gear"], ["index.html", "Shadow Command", "home"]]]];
  const TABS = [["deck.html", "Deck", "deck"], ["workspace.html#reels", "Create", "video"], ["analytics.html", "Stats", "chart"], ["downloads.html", "Files", "download"], ["index.html", "Home", "home"]];
  const here = () => location.pathname.split("/").pop() || "index.html";
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ls = (k, d) => { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } };
  // next tech-team health check: every 6 hours at :21 UTC (same as Shadow Command)
  function nextSweep() { const now = new Date(); for (let k = 0; k <= 7; k++) { const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), now.getUTCHours() + k, 21)); if (d.getUTCHours() % 6 === 0 && d > now) return d - now; } return 0; }
  const hm = (ms) => { const m = Math.max(0, Math.round(ms / 60000)); return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m`; };
  function shell(opts) {
    const st = document.createElement("style"); st.textContent = CSS; document.head.appendChild(st);
    if (!document.querySelector('link[href*="fonts.googleapis"]')) { const l = document.createElement("link"); l.rel = "stylesheet"; l.href = "https://fonts.googleapis.com/css2?family=Cinzel:wght@500;700&family=Chakra+Petch:wght@500;600&family=IBM+Plex+Sans:wght@400;500;600&family=Share+Tech+Mono&display=swap"; document.head.appendChild(l); }
    const page = here(); const main = document.getElementById("main");
    const name = ls("mx-ws:supreme", "") || "MmannXdream"; let av = ""; try { av = localStorage.getItem("mx-profile-avatar") || ""; } catch (e) {}
    const top = document.createElement("header"); top.className = "dk-top";
    top.innerHTML = `<a class="dk-brand" href="index.html" aria-label="MmannXdream, Shadow Command home"><span class="mk" aria-hidden="true"><i>M</i></span><span><b>${esc(opts.title || "COMMAND DECK")}</b><small>MMANNXDREAM · SHADOW COMMAND</small></span></a>
      <div class="dk-stat" aria-label="System status">
        <span class="pill keep" id="dkNet"><span class="dot" aria-hidden="true"></span><span id="dkNetT">ONLINE</span></span>
        <span class="pill hide-sm">COMPANIONS <b>27 / 27</b></span><span class="pill hide-md">STUDIO <b>7</b> · TECH <b>20</b></span>
        <span class="pill hide-sm" title="Next tech-team health check">NEXT SWEEP <b id="dkSweep">--</b></span></div>
      <a class="dk-av${av ? " img" : ""}" href="index.html#profile" aria-label="Profile: ${esc(name)}" ${av ? `style="background-image:url(${esc(av)})"` : ""}>${esc(name.charAt(0).toUpperCase())}</a>`;
    const wrap = document.createElement("div"); wrap.className = "dk-wrap";
    const side = document.createElement("nav"); side.className = "dk-side"; side.setAttribute("aria-label", "App sections");
    side.innerHTML = NAV.map(([h, items]) => `<h2>${h}</h2>` + items.map(([u, t, ic]) => `<a href="${u}"${u === page ? ' aria-current="page"' : ""}>${svg(ic)}<span>${t}</span></a>`).join("")).join("") + `<div class="foot">All data stays on this device.</div>`;
    const tabs = document.createElement("nav"); tabs.className = "dk-tabs"; tabs.setAttribute("aria-label", "Quick sections");
    tabs.innerHTML = TABS.map(([u, t, ic]) => `<a href="${u}"${u === page ? ' aria-current="page"' : ""}>${svg(ic)}<span>${t}</span></a>`).join("");
    main.parentNode.insertBefore(top, main); main.parentNode.insertBefore(wrap, main); wrap.append(side, main); main.classList.add("dk-main"); document.body.appendChild(tabs);
    const net = () => { const on = navigator.onLine; document.querySelector("#dkNet .dot").classList.toggle("off", !on); document.getElementById("dkNetT").textContent = on ? "ONLINE" : "OFFLINE · LOCAL"; };
    net(); addEventListener("online", net); addEventListener("offline", net);
    const sw = () => { const el = document.getElementById("dkSweep"); if (el) el.textContent = hm(nextSweep()); }; sw(); setInterval(sw, 30000);
  }
  // tooltips that follow the pointer (charts and cards)
  let tipEl = null;
  function tip(html, x, y) { if (!tipEl) { tipEl = document.createElement("div"); tipEl.className = "tip"; tipEl.setAttribute("role", "status"); document.body.appendChild(tipEl); }
    if (html == null) { tipEl.hidden = true; return; } tipEl.hidden = false; tipEl.innerHTML = html; const r = tipEl.getBoundingClientRect();
    tipEl.style.left = Math.min(innerWidth - r.width - 8, Math.max(8, x + 14)) + "px"; tipEl.style.top = Math.min(innerHeight - r.height - 8, Math.max(8, y + 14)) + "px"; }
  const fmtBytes = (n) => n >= 1073741824 ? (n / 1073741824).toFixed(1) + " GB" : n >= 1048576 ? (n / 1048576).toFixed(1) + " MB" : Math.max(0, Math.round(n / 1024)) + " KB";
  const fmtDur = (ms) => { const s = Math.round(ms / 1000); return s < 60 ? s + " s" : s < 3600 ? Math.floor(s / 60) + "m " + String(s % 60).padStart(2, "0") + "s" : (s / 3600).toFixed(1) + " h"; };
  const ago = (t) => { const s = Math.round((Date.now() - t) / 1000); return s < 60 ? "just now" : s < 3600 ? Math.floor(s / 60) + " min ago" : s < 86400 ? Math.floor(s / 3600) + " h ago" : Math.floor(s / 86400) + " d ago"; };
  // task kinds: name, icon and the validated chart colour (fixed order, never cycled)
  const KIND = { make: ["Videos", "🎬", "#16abc9"], plan: ["Plans", "🧠", "#9a72ff"], clips: ["Clips", "✂️", "#22b874"], export: ["Downloads", "📦", "#cf8a24"], filter: ["Filters", "🎨", "#e85aac"], upscale: ["Upscales", "🔍", "#5f7cf0"], find: ["Clip finding", "🔎", "#22b874"] };
  window.MXDeck = { shell, svg, esc, ls, tip, fmtBytes, fmtDur, ago, KIND, hm, nextSweep };
})();
