// MXAnim: the animation kit behind "Make the video". Everything is drawn in code (no image assets), following the
// javascript-animation / caption-animation / threejs-animation skills:
//   characters()  - 2D cartoon characters built from rounded forms: blink, look, talk (mouth moves on their lines), bob
//   scene()       - layered 2D worlds with parallax: night, meadow, space, underwater, city, bedroom, studio, sunset
//   make3D()      - a Three.js world (island, planet, meadow, city) the 2D characters stand in ("2D characters, 3D world")
//   captions      - dialogue only: 1-3 word pages that pop in, active word highlighted, speaker tag, matching emoji
(function () {
  const TAU = Math.PI * 2;
  const rng = (seed) => () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  const ease = (x) => x < 0 ? 0 : x > 1 ? 1 : x * x * (3 - 2 * x);
  const spring = (x) => x <= 0 ? 0 : x >= 1 ? 1 : 1 - Math.cos(x * 4.2) * Math.exp(-x * 5.5);   // pop with overshoot
  function ell(g, x, y, rx, ry, fill, rot = 0) { g.beginPath(); g.ellipse(x, y, Math.abs(rx), Math.abs(ry), rot, 0, TAU); g.fillStyle = fill; g.fill(); }
  function rr(g, x, y, w, h, r, fill) { g.beginPath(); g.roundRect ? g.roundRect(x, y, w, h, r) : g.rect(x, y, w, h); g.fillStyle = fill; g.fill(); }

  // ---------------- cast ----------------
  const KINDS = {
    bunny: { words: /\b(bunny|bunnies|rabbit|hare)\b/i, body: "#f4f1fb", dark: "#d9d2ea", accent: "#ff9bb8", name: "Bunny" },
    cat: { words: /\b(cat|kitty|kitten)\b/i, body: "#f6a54c", dark: "#d9822b", accent: "#ffd0a8", name: "Kitty" },
    bear: { words: /\b(bear|teddy)\b/i, body: "#a8714a", dark: "#80532f", accent: "#e6c3a0", name: "Teddy" },
    fox: { words: /\b(fox)\b/i, body: "#ef7b3c", dark: "#c95a22", accent: "#fff3e6", name: "Fox" },
    owl: { words: /\b(owl)\b/i, body: "#8a6a50", dark: "#6a4e38", accent: "#f2dcc0", name: "Owl" },
    dino: { words: /\b(dino|dinosaur|dragon)\b/i, body: "#6cc56a", dark: "#4a9a48", accent: "#cff2b8", name: "Dino" },
    robot: { words: /\b(robot|bot|ai|android)\b/i, body: "#b9c6d8", dark: "#8796ad", accent: "#3fe0ff", name: "Robo" },
    kid: { words: /\b(boy|girl|kid|child|baby|student|i|me|my)\b/i, body: "#ffd2ad", dark: "#e8b48a", accent: "#7b5cff", name: "Mia" },
    moon: { words: /\b(moon)\b/i, body: "#ffe08a", dark: "#f2c55c", accent: "#fff6d0", name: "Moon", float: true },
    star: { words: /\b(star|stars)\b/i, body: "#ffd84a", dark: "#f0b92c", accent: "#fff3b0", name: "Star", float: true },
  };
  function cast(text, type, style) {
    const t = String(text || ""); const found = [];
    for (const [k, v] of Object.entries(KINDS)) if (k !== "kid" && v.words.test(t)) found.push(k);
    const kidsy = /kids|bedtime/i.test(style || "") || type === "kids";
    if (!found.filter((k) => !KINDS[k].float).length) found.unshift(type === "explainer" || /tech|science|code|ai\b/i.test(t) ? "robot" : kidsy ? "bunny" : "kid");
    if (kidsy && found.length < 2) found.push(/night|sleep|bed|dream/i.test(t) || /bedtime/i.test(style || "") ? "moon" : "owl");
    return [...new Set(found)].slice(0, 3).map((k) => ({ kind: k, name: KINDS[k].name }));
  }

  // ---------------- characters ----------------
  // draw(g, kind, x (centre), y (feet), s (scale ~ head radius px), o:{t, talk, look, flip, wave})
  function character(g, kind, x, y, s, o = {}) {
    const k = KINDS[kind] || KINDS.kid; const t = o.t || 0; const flip = o.flip ? -1 : 1;
    const blink = ((t + (x % 7)) % 3.6) < 0.13; const look = (o.look || 0) * s * 0.08;
    const talk = o.talk ? 0.25 + 0.75 * Math.abs(Math.sin(t * 13 + Math.sin(t * 5))) : 0;
    const bob = Math.sin(t * 2.1 + x) * s * 0.05 + (o.talk ? Math.abs(Math.sin(t * 6.5)) * s * 0.04 : 0);
    g.save(); g.translate(x, y - bob); g.scale(flip, 1);
    if (k.float) { // moon / star: a floating face with a glow
      const gl = g.createRadialGradient(0, -s * 1.2, s * 0.3, 0, -s * 1.2, s * 2.4); gl.addColorStop(0, k.accent + "aa"); gl.addColorStop(1, k.accent + "00"); g.fillStyle = gl; g.fillRect(-s * 3, -s * 4, s * 6, s * 6);
      g.translate(0, -s * 1.2); g.rotate(Math.sin(t * 0.8) * 0.06);
      if (kind === "moon") { ell(g, 0, 0, s, s, k.body); ell(g, -s * 0.35, -s * 0.35, s * 0.16, s * 0.13, k.dark); ell(g, s * 0.4, s * 0.3, s * 0.12, s * 0.1, k.dark); }
      else { g.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? s * 0.5 : s * 1.05; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } g.closePath(); g.fillStyle = k.body; g.lineJoin = "round"; g.strokeStyle = k.body; g.lineWidth = s * 0.25; g.stroke(); g.fill(); }
      face(g, 0, s * 0.05, s * 0.85, k, { blink: o.sleepy ? true : blink, talk, look });
      g.restore(); return { mouth: [x, y - s * 1.1] };
    }
    const ground = 0; const bodyH = s * 1.25, bodyW = s * 0.95;
    ell(g, 0, ground + s * 0.04, s * 0.95, s * 0.16, "rgba(0,0,0,.22)");                       // shadow
    if (kind === "fox") { g.save(); g.rotate(Math.sin(t * 2) * 0.15); ell(g, -s * 0.95, -s * 0.55, s * 0.6, s * 0.28, k.body, -0.6); ell(g, -s * 1.38, -s * 0.85, s * 0.2, s * 0.14, "#fff", -0.6); g.restore(); }
    if (kind === "dino") { ell(g, -s * 0.9, -s * 0.35, s * 0.75, s * 0.25, k.body, 0.4); }
    // feet
    ell(g, -s * 0.38, ground - s * 0.08, s * 0.3, s * 0.16, k.dark); ell(g, s * 0.38, ground - s * 0.08, s * 0.3, s * 0.16, k.dark);
    // body
    if (kind === "robot") rr(g, -bodyW * 0.85, ground - bodyH - s * 0.05, bodyW * 1.7, bodyH, s * 0.3, k.body);
    else ell(g, 0, ground - bodyH * 0.5 - s * 0.05, bodyW, bodyH * 0.55, kind === "kid" ? "#7b5cff" : k.body);
    if (kind === "owl" || kind === "bear" || kind === "bunny" || kind === "cat" || kind === "dino" || kind === "fox") ell(g, 0, ground - bodyH * 0.45, bodyW * 0.6, bodyH * 0.38, k.accent);
    if (kind === "robot") { rr(g, -s * 0.45, ground - bodyH * 0.8, s * 0.9, s * 0.5, s * 0.1, "#2a3550"); ell(g, -s * 0.18, ground - bodyH * 0.55, s * 0.08, s * 0.08, (t * 2 | 0) % 2 ? "#3fe0ff" : "#ff5a7a"); ell(g, s * 0.18, ground - bodyH * 0.55, s * 0.08, s * 0.08, "#5ef0a8"); }
    if (kind === "dino") for (let i = 0; i < 4; i++) ell(g, -s * 0.1 - i * s * 0.22, ground - bodyH - s * 0.35 + i * s * 0.16, s * 0.12, s * 0.16, k.dark);
    // arms (mitts); one waves when talking
    const wave = o.talk ? Math.sin(t * 7) * 0.5 - 0.6 : 0.2;
    g.save(); g.translate(-bodyW * 0.9, ground - bodyH * 0.65); g.rotate(0.5); ell(g, 0, s * 0.3, s * 0.17, s * 0.36, kind === "kid" ? "#ffd2ad" : kind === "owl" ? k.dark : k.body); g.restore();
    g.save(); g.translate(bodyW * 0.9, ground - bodyH * 0.65); g.rotate(-0.5 + wave); ell(g, 0, s * 0.3, s * 0.17, s * 0.36, kind === "kid" ? "#ffd2ad" : kind === "owl" ? k.dark : k.body); g.restore();
    // head
    const hy = ground - bodyH - s * 0.65;
    if (kind === "bunny") { for (const sx of [-1, 1]) { g.save(); g.translate(sx * s * 0.38, hy - s * 0.7); g.rotate(sx * (0.15 + Math.sin(t * 1.7 + sx) * 0.06)); ell(g, 0, -s * 0.45, s * 0.24, s * 0.7, k.body); ell(g, 0, -s * 0.42, s * 0.12, s * 0.52, k.accent); g.restore(); } }
    if (kind === "cat" || kind === "fox") for (const sx of [-1, 1]) { g.beginPath(); g.moveTo(sx * s * 0.75, hy - s * 0.35); g.quadraticCurveTo(sx * s * 0.7, hy - s * 1.25, sx * s * 0.2, hy - s * 0.8); g.closePath(); g.fillStyle = k.body; g.fill(); }
    if (kind === "bear") for (const sx of [-1, 1]) { ell(g, sx * s * 0.68, hy - s * 0.68, s * 0.28, s * 0.28, k.body); ell(g, sx * s * 0.68, hy - s * 0.68, s * 0.15, s * 0.15, k.accent); }
    if (kind === "owl") for (const sx of [-1, 1]) { g.beginPath(); g.moveTo(sx * s * 0.8, hy - s * 0.4); g.lineTo(sx * s * 0.75, hy - s * 1.1); g.lineTo(sx * s * 0.35, hy - s * 0.78); g.closePath(); g.fillStyle = k.dark; g.fill(); }
    if (kind === "robot") { g.strokeStyle = "#8796ad"; g.lineWidth = s * 0.07; g.beginPath(); g.moveTo(0, hy - s * 0.85); g.lineTo(0, hy - s * 1.3); g.stroke(); ell(g, 0, hy - s * 1.35, s * 0.13, s * 0.13, (Math.sin(t * 5) > 0) ? "#3fe0ff" : "#9b6bff"); rr(g, -s * 0.95, hy - s * 0.85, s * 1.9, s * 1.6, s * 0.4, k.body); rr(g, -s * 0.78, hy - s * 0.62, s * 1.56, s * 1.1, s * 0.3, "#1a2238"); }
    else ell(g, 0, hy, s * 0.95, s * 0.88, kind === "kid" ? k.body : k.body);
    if (kind === "kid") { g.fillStyle = "#4a2c1d"; g.beginPath(); g.ellipse(0, hy - s * 0.35, s * 0.98, s * 0.62, 0, Math.PI, TAU); g.fill(); for (let i = -2; i <= 2; i++) ell(g, i * s * 0.32, hy - s * 0.42, s * 0.24, s * 0.3, "#4a2c1d", i * 0.3); ell(g, s * 0.9, hy - s * 0.1, s * 0.22, s * 0.42, "#4a2c1d", 0.2); ell(g, -s * 0.9, hy - s * 0.1, s * 0.22, s * 0.42, "#4a2c1d", -0.2); }
    if (kind === "bear" || kind === "fox" || kind === "dino") ell(g, 0, hy + s * 0.32, s * 0.45, s * 0.32, k.accent);
    face(g, 0, hy, s, k, { blink, talk, look, robot: kind === "robot", beak: kind === "owl", cat: kind === "cat" || kind === "fox", nose: kind === "bunny" || kind === "bear" || kind === "cat" || kind === "fox" });
    g.restore();
    return { mouth: [x, hy + y] };
  }
  function face(g, x, y, s, k, o) {
    if (o.robot) { const ec = "#3fe0ff"; for (const sx of [-1, 1]) { if (o.blink) rr(g, x + sx * s * 0.38 - s * 0.16, y - s * 0.12, s * 0.32, s * 0.06, 3, ec); else ell(g, x + sx * s * 0.38 + o.look, y - s * 0.1, s * 0.15, s * 0.19, ec); }
      const bars = 5; for (let i = 0; i < bars; i++) { const h = s * (0.05 + (o.talk ? 0.18 * Math.abs(Math.sin(i * 1.7 + o.talk * 9)) : 0.02)); rr(g, x - s * 0.36 + i * s * 0.16, y + s * 0.3 - h / 2, s * 0.1, h, 2, ec); } return; }
    const ey = y - s * 0.02, ex = s * 0.36;
    for (const sx of [-1, 1]) {
      if (o.beak) ell(g, x + sx * ex, ey - s * 0.05, s * 0.3, s * 0.3, "#fff");
      if (o.blink) { g.strokeStyle = "#2a1d2e"; g.lineWidth = s * 0.07; g.lineCap = "round"; g.beginPath(); g.arc(x + sx * ex, ey, s * 0.13, 0.15 * Math.PI, 0.85 * Math.PI); g.stroke(); }
      else { ell(g, x + sx * ex + o.look, ey, s * 0.13, s * 0.16, "#2a1d2e"); ell(g, x + sx * ex + o.look + s * 0.05, ey - s * 0.06, s * 0.05, s * 0.05, "#fff"); }
    }
    ell(g, x - s * 0.58, y + s * 0.22, s * 0.16, s * 0.1, "rgba(255,120,150,.45)"); ell(g, x + s * 0.58, y + s * 0.22, s * 0.16, s * 0.1, "rgba(255,120,150,.45)");
    if (o.beak) { g.beginPath(); g.moveTo(x - s * 0.1, y + s * 0.15); g.lineTo(x + s * 0.1, y + s * 0.15); g.lineTo(x, y + s * 0.35 + (o.talk ? s * 0.1 * o.talk : 0)); g.closePath(); g.fillStyle = "#f2a33a"; g.fill(); return; }
    if (o.nose) ell(g, x, y + s * 0.16, s * 0.09, s * 0.07, k.accent === "#fff3e6" ? "#2a1d2e" : "#ff7a9c");
    if (o.cat) { g.strokeStyle = "rgba(42,29,46,.5)"; g.lineWidth = s * 0.025; for (const sx of [-1, 1]) for (const dy of [-0.03, 0.05]) { g.beginPath(); g.moveTo(x + sx * s * 0.2, y + s * (0.22 + dy)); g.lineTo(x + sx * s * 0.75, y + s * (0.16 + dy * 2)); g.stroke(); } }
    const my = y + s * 0.34;
    if (o.talk) ell(g, x, my, s * 0.15, s * 0.04 + s * 0.13 * o.talk, "#5a1f2e");
    else { g.strokeStyle = "#5a1f2e"; g.lineWidth = s * 0.06; g.lineCap = "round"; g.beginPath(); g.arc(x, my - s * 0.08, s * 0.14, 0.2 * Math.PI, 0.8 * Math.PI); g.stroke(); }
  }

  // ---------------- 2D scenes ----------------
  function sceneFor(text, style, type) {
    const t = String(text || "");
    if (/space|planet|rocket|galax|astronaut|black hole/i.test(t)) return "space";
    if (/ocean|sea|fish|underwater|whale|mermaid/i.test(t)) return "underwater";
    if (/city|street|traffic|building|office/i.test(t)) return "city";
    if (/bedroom|room|home|house|school|class/i.test(t) && !/night|sleep|bed/i.test(t)) return "room";
    if (/night|sleep|bedtime|dream|moon|star/i.test(t) || /bedtime/i.test(style || "")) return "night";
    if (/sunset|evening|dusk/i.test(t)) return "sunset";
    if (/forest|garden|meadow|park|farm|flower|tree|jungle/i.test(t)) return "meadow";
    if (type === "ad" || /product/i.test(style || "")) return "studio";
    if (type === "explainer" || /explainer|documentary/i.test(style || "")) return "studio";
    if (/cinematic/i.test(style || "")) return "sunset";
    if (/anime/i.test(style || "")) return "city";
    return "meadow";
  }
  const stars = (() => { const r = rng(7); return Array.from({ length: 140 }, () => ({ x: r(), y: r() * 0.7, s: 0.5 + r() * 1.8, p: r() * TAU })); })();
  function sky(g, W, H, a, b) { const gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, a); gr.addColorStop(1, b); g.fillStyle = gr; g.fillRect(0, 0, W, H); }
  function hills(g, W, H, base, amp, color, phase, px) { g.beginPath(); g.moveTo(-W, H); for (let x = -W; x <= W * 2; x += W / 40) g.lineTo(x + px, base + Math.sin(x / W * 4 + phase) * amp + Math.sin(x / W * 9 + phase * 2) * amp * 0.35); g.lineTo(W * 2, H); g.closePath(); g.fillStyle = color; g.fill(); }
  function tree(g, x, y, s, c1, c2) { rr(g, x - s * 0.08, y - s * 0.7, s * 0.16, s * 0.7, s * 0.05, "#6b4a32"); ell(g, x, y - s * 0.95, s * 0.5, s * 0.45, c1); ell(g, x - s * 0.25, y - s * 0.8, s * 0.32, s * 0.28, c2); ell(g, x + s * 0.27, y - s * 0.82, s * 0.3, s * 0.27, c2); }
  // scene(g, kind, W, H, t, camX) - camX shifts layers for parallax; returns groundY
  function scene(g, kind, W, H, t, camX = 0, opts = {}) {
    const gy = H * 0.8, u = Math.min(W, H) / 1080;
    if (kind === "night") {
      sky(g, W, H, "#0b0f2e", "#3a3a7a");
      for (const s of stars) { const a = 0.5 + 0.5 * Math.sin(t * 2 + s.p); g.globalAlpha = a; ell(g, ((s.x * W - camX * 0.05) % W + W) % W, s.y * H, s.s * u * 2, s.s * u * 2, "#fff"); } g.globalAlpha = 1;
      if (!opts.moonChar) { const mx = W * 0.78 - camX * 0.08, my = H * 0.14; const gl = g.createRadialGradient(mx, my, 10, mx, my, 220 * u); gl.addColorStop(0, "#fff6c8aa"); gl.addColorStop(1, "#fff6c800"); g.fillStyle = gl; g.fillRect(0, 0, W, H); ell(g, mx, my, 70 * u, 70 * u, "#fff3c4"); ell(g, mx + 28 * u, my - 18 * u, 62 * u, 62 * u, "#2b2d66"); }
      hills(g, W, H, H * 0.62, H * 0.04, "#232457", 1, -camX * 0.2); hills(g, W, H, H * 0.7, H * 0.035, "#1b1c47", 2.6, -camX * 0.4);
      const hx = W * 0.2 - camX * 0.4, hy = H * 0.7; rr(g, hx - 70 * u, hy - 90 * u, 140 * u, 100 * u, 6, "#2e2560"); g.beginPath(); g.moveTo(hx - 90 * u, hy - 85 * u); g.lineTo(hx, hy - 160 * u); g.lineTo(hx + 90 * u, hy - 85 * u); g.closePath(); g.fillStyle = "#3d2f74"; g.fill(); rr(g, hx - 22 * u, hy - 62 * u, 44 * u, 38 * u, 4, "#ffd36b");
      hills(g, W, H, gy, H * 0.015, "#141538", 4, -camX);
      for (let i = 0; i < 12; i++) { const fx = ((i * 0.13 + Math.sin(t * 0.3 + i) * 0.05) % 1) * W, fy = H * (0.62 + 0.12 * Math.sin(t * 0.7 + i * 2)); g.globalAlpha = 0.4 + 0.6 * Math.abs(Math.sin(t * 2 + i)); ell(g, fx, fy, 5 * u, 5 * u, "#e7ff8a"); } g.globalAlpha = 1;
    } else if (kind === "meadow" || kind === "sunset") {
      if (kind === "sunset") sky(g, W, H, "#2b1a4a", "#ff9a5a"); else sky(g, W, H, "#6ec6ff", "#d8f3ff");
      const sx = W * 0.8 - camX * 0.05, sy = kind === "sunset" ? H * 0.55 : H * 0.15; const gl = g.createRadialGradient(sx, sy, 10, sx, sy, 260 * u); gl.addColorStop(0, kind === "sunset" ? "#ffd27aaa" : "#fff8b0cc"); gl.addColorStop(1, "#fff8b000"); g.fillStyle = gl; g.fillRect(0, 0, W, H); ell(g, sx, sy, 80 * u, 80 * u, kind === "sunset" ? "#ffcf6a" : "#fff27a");
      for (let i = 0; i < 4; i++) { const cx = (((i * 0.31 + t * 0.012 * (1 + i * 0.3)) % 1.3) - 0.15) * W - camX * 0.1, cy = H * (0.1 + i * 0.07); for (const [dx, dy, r] of [[0, 0, 60], [55, 10, 45], [-50, 12, 42], [20, -25, 40]]) ell(g, cx + dx * u, cy + dy * u, r * u, r * 0.8 * u, kind === "sunset" ? "rgba(255,200,220,.75)" : "rgba(255,255,255,.92)"); }
      hills(g, W, H, H * 0.6, H * 0.05, kind === "sunset" ? "#5b3a6e" : "#8fd46a", 0.5, -camX * 0.2);
      for (let i = 0; i < 7; i++) tree(g, ((i * 0.17 + 0.05) * W * 1.4 - camX * 0.4) % (W * 1.4) - W * 0.1, H * 0.66 + (i % 2) * 12 * u, (140 + (i % 3) * 30) * u, kind === "sunset" ? "#3a5a3a" : "#4caf50", kind === "sunset" ? "#466b44" : "#66c766");
      hills(g, W, H, H * 0.7, H * 0.03, kind === "sunset" ? "#46305a" : "#6cc04a", 2.2, -camX * 0.5);
      hills(g, W, H, gy, H * 0.012, kind === "sunset" ? "#35244a" : "#58b03c", 5, -camX);
      const r2 = rng(3); for (let i = 0; i < 40; i++) { const fx = ((r2() * W * 1.6 - camX) % (W * 1.6) + W * 1.6) % (W * 1.6) - W * 0.3, fy = gy + r2() * (H - gy); ell(g, fx, fy, 6 * u, 6 * u, ["#ff7aa8", "#fff27a", "#ffffff", "#b58cff"][i % 4]); }
    } else if (kind === "space") {
      sky(g, W, H, "#05020f", "#1d0b3a");
      for (const [cx, cy, r, c] of [[0.2, 0.3, 0.5, "#7b3cff33"], [0.8, 0.6, 0.6, "#3fe0ff22"]]) { const n = g.createRadialGradient(cx * W, cy * H, 0, cx * W, cy * H, r * W); n.addColorStop(0, c); n.addColorStop(1, "#00000000"); g.fillStyle = n; g.fillRect(0, 0, W, H); }
      for (const s of stars) { g.globalAlpha = 0.4 + 0.6 * Math.abs(Math.sin(t + s.p)); ell(g, ((s.x * W - camX * 0.05) % W + W) % W, s.y * H * 1.3, s.s * u * 2, s.s * u * 2, "#fff"); } g.globalAlpha = 1;
      const px = W * 0.72 - camX * 0.1, py = H * 0.3, pr = 170 * u; const pg = g.createRadialGradient(px - pr * 0.4, py - pr * 0.4, pr * 0.1, px, py, pr); pg.addColorStop(0, "#ffb27a"); pg.addColorStop(1, "#b0427a"); ell(g, px, py, pr, pr, pg);
      g.strokeStyle = "rgba(255,220,180,.7)"; g.lineWidth = 10 * u; g.beginPath(); g.ellipse(px, py, pr * 1.7, pr * 0.35, -0.3, 0, TAU); g.stroke();
      ell(g, W / 2, H + H * 0.35 - 0, W * 0.9, H * 0.6, "#3a2a5a"); for (let i = 0; i < 8; i++) ell(g, (i * 0.15 * W - camX * 0.6) % W, H * 0.86 + (i % 3) * 20 * u, 40 * u, 14 * u, "#2a1d44");
    } else if (kind === "underwater") {
      sky(g, W, H, "#0d6fa8", "#0a2a5a");
      for (let i = 0; i < 6; i++) { g.save(); g.globalAlpha = 0.08; g.fillStyle = "#e8fbff"; g.beginPath(); const x = (i * 0.2 + Math.sin(t * 0.3 + i) * 0.03) * W; g.moveTo(x, 0); g.lineTo(x + 80 * u, 0); g.lineTo(x + 260 * u, H); g.lineTo(x + 120 * u, H); g.fill(); g.restore(); }
      ell(g, W / 2, H * 1.02, W * 0.9, H * 0.2, "#e8c98a");
      for (let i = 0; i < 9; i++) { const sx = (i * 0.12 * W - camX * 0.5 + W) % W; g.strokeStyle = i % 2 ? "#2fae6e" : "#1f8a55"; g.lineWidth = 14 * u; g.lineCap = "round"; g.beginPath(); g.moveTo(sx, H); for (let k = 1; k <= 6; k++) g.lineTo(sx + Math.sin(t * 1.5 + k * 0.8 + i) * 18 * u, H - k * 45 * u); g.stroke(); }
      const r3 = rng(11); for (let i = 0; i < 30; i++) { const bx = r3() * W, sp = 40 + r3() * 80; const by = H - ((t * sp + r3() * H) % H); g.strokeStyle = "rgba(255,255,255,.6)"; g.lineWidth = 2; g.beginPath(); g.arc(bx + Math.sin(t + i) * 10, by, (4 + r3() * 10) * u, 0, TAU); g.stroke(); }
    } else if (kind === "city") {
      sky(g, W, H, "#1a0f3a", "#ff7a9a");
      const r4 = rng(5); for (let layer = 0; layer < 2; layer++) for (let i = 0; i < 14; i++) { const bw = (80 + r4() * 90) * u, bh = (200 + r4() * 380) * u * (layer ? 1 : 0.75); const bx = ((i * 110 * u * (layer ? 1.2 : 1) - camX * (layer ? 0.5 : 0.25)) % (W * 1.4) + W * 1.4) % (W * 1.4) - W * 0.2; const by = gy - bh;
        rr(g, bx, by, bw, bh + 40, 4, layer ? "#2a1d55" : "#3a2a6a"); for (let wy = by + 20 * u; wy < gy - 20 * u; wy += 34 * u) for (let wx = bx + 12 * u; wx < bx + bw - 16 * u; wx += 26 * u) if (r4() > 0.45) rr(g, wx, wy, 12 * u, 16 * u, 2, r4() > 0.5 ? "#ffd36b" : "#7fe7ff"); }
      rr(g, 0, gy, W, H - gy, 0, "#221a3a"); for (let i = 0; i < 10; i++) rr(g, ((i * 0.14 * W - camX) % W + W) % W, gy + (H - gy) * 0.45, 60 * u, 8 * u, 3, "#ffd36b");
    } else if (kind === "room") {
      sky(g, W, H, "#ffd9c0", "#f7b9a0"); rr(g, W * 0.6 - camX * 0.2, H * 0.12, W * 0.28, H * 0.26, 12, "#7fc7ff"); rr(g, W * 0.6 - camX * 0.2, H * 0.12, W * 0.28, H * 0.26, 12, "rgba(255,255,255,.15)");
      g.strokeStyle = "#fff"; g.lineWidth = 10 * u; g.strokeRect(W * 0.6 - camX * 0.2, H * 0.12, W * 0.28, H * 0.26); g.beginPath(); g.moveTo(W * 0.74 - camX * 0.2, H * 0.12); g.lineTo(W * 0.74 - camX * 0.2, H * 0.38); g.stroke();
      rr(g, W * 0.06 - camX * 0.3, H * 0.55, W * 0.36, H * 0.16, 20, "#8a6af0"); rr(g, W * 0.06 - camX * 0.3, H * 0.5, W * 0.12, H * 0.08, 20, "#fff");
      const lx = W * 0.5 - camX * 0.3; rr(g, lx - 6 * u, H * 0.42, 12 * u, H * 0.3, 4, "#6b4a32"); g.beginPath(); g.moveTo(lx - 60 * u, H * 0.42); g.lineTo(lx + 60 * u, H * 0.42); g.lineTo(lx + 35 * u, H * 0.34); g.lineTo(lx - 35 * u, H * 0.34); g.fillStyle = "#ffcf6a"; g.fill();
      rr(g, 0, gy, W, H - gy, 0, "#c98a5a"); for (let i = 0; i < 8; i++) rr(g, ((i * 0.15 * W - camX) % W + W) % W, gy, 4 * u, H - gy, 0, "rgba(0,0,0,.08)");
    } else { // studio
      sky(g, W, H, opts.pal ? opts.pal[0] : "#0f172a", opts.pal ? opts.pal[1] : "#1e3a5f");
      const sp = g.createRadialGradient(W / 2, H * 0.1, 10, W / 2, H * 0.55, H * 0.7); sp.addColorStop(0, "rgba(255,255,255,.28)"); sp.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = sp; g.beginPath(); g.moveTo(W * 0.42, 0); g.lineTo(W * 0.58, 0); g.lineTo(W * 0.95, gy); g.lineTo(W * 0.05, gy); g.fill();
      for (let i = 0; i < 18; i++) { g.strokeStyle = "rgba(255,255,255,.05)"; g.lineWidth = 2; g.beginPath(); g.moveTo(((i / 18) * W * 1.5 - camX * 0.3) % (W * 1.5), 0); g.lineTo(((i / 18) * W * 1.5 - camX * 0.3) % (W * 1.5) - W * 0.2, H); g.stroke(); }
      rr(g, 0, gy, W, H - gy, 0, "rgba(0,0,0,.35)"); ell(g, W / 2, gy + 30 * u, W * 0.35, 40 * u, "rgba(255,255,255,.08)");
    }
    return gy;
  }

  // ---------------- 3D world (Three.js) ----------------
  let threeP = null;
  function loadThree() {
    if (window.THREE) return Promise.resolve(window.THREE);
    if (!threeP) threeP = new Promise((ok, no) => { const s = document.createElement("script"); s.src = window.__MX_THREE_SRC || "vendor/three.min.js"; s.onload = () => ok(window.THREE); s.onerror = () => { threeP = null; no(new Error("3D engine couldn't load.")); }; document.head.append(s); });
    return threeP;
  }
  async function make3D(kind, W, H, opts = {}) {
    const THREE = await loadThree(); const canvas = document.createElement("canvas"); canvas.width = W; canvas.height = H;
    const r = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true }); r.setSize(W, H, false); r.setPixelRatio(1);
    const sc = new THREE.Scene(); const cam = new THREE.PerspectiveCamera(45, W / H, 0.1, 200); const night = kind === "night" || kind === "space" || kind === "city";
    sc.background = new THREE.Color(night ? (kind === "space" ? 0x05020f : 0x101540) : kind === "sunset" ? 0x5a3a7a : kind === "underwater" ? 0x0b4a7a : 0x8fd3ff);
    sc.fog = new THREE.Fog(sc.background, 18, 60);
    sc.add(new THREE.HemisphereLight(night ? 0x8899ff : 0xffffff, night ? 0x221133 : 0x557744, night ? 0.6 : 1.0));
    const sun = new THREE.DirectionalLight(night ? 0xbfcfff : 0xfff2cc, night ? 0.7 : 1.2); sun.position.set(5, 10, 6); sc.add(sun);
    const mat = (c, e) => new THREE.MeshStandardMaterial({ color: c, flatShading: true, roughness: 0.9, emissive: e || 0x000000 });
    const spin = [];
    if (kind === "space") {
      const planet = new THREE.Mesh(new THREE.IcosahedronGeometry(3.2, 2), mat(0xd96a8a)); planet.position.set(3, 2.5, -10); sc.add(planet); spin.push(planet);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(5, 0.25, 6, 48), mat(0xffd2a0)); ring.rotation.x = 1.2; ring.position.copy(planet.position); sc.add(ring);
      const ground = new THREE.Mesh(new THREE.IcosahedronGeometry(12, 3), mat(0x4a3a6a)); ground.position.set(0, -13.2, -2); sc.add(ground); spin.push(ground);
    } else {
      const geo = new THREE.PlaneGeometry(80, 80, 40, 40); const pos = geo.attributes.position; for (let i = 0; i < pos.count; i++) { const x = pos.getX(i), y = pos.getY(i); const d = Math.hypot(x, y); pos.setZ(i, d < 7 ? 0 : Math.sin(x * 0.25) * Math.cos(y * 0.2) * 1.6 + (d - 7) * 0.08); } geo.computeVertexNormals();
      const groundCol = kind === "night" ? 0x3a4f8a : kind === "sunset" ? 0x5a4a6a : kind === "underwater" ? 0xd8c088 : kind === "city" ? 0x2a2440 : 0x6cc04a;
      const ground = new THREE.Mesh(geo, mat(groundCol)); ground.rotation.x = -Math.PI / 2; sc.add(ground);
      const rr2 = rng(9);
      // trees/buildings only behind the characters, never between them and the camera
      for (let i = 0; i < 26; i++) { const a = Math.PI + 0.45 + rr2() * (Math.PI - 0.9), d = 7.5 + rr2() * 16; const x = Math.cos(a) * d, z = Math.sin(a) * d - 6;
        if (kind === "city") { const h = 2 + rr2() * 9; const b = new THREE.Mesh(new THREE.BoxGeometry(1.6 + rr2() * 2, h, 1.6 + rr2() * 2), mat(0x3a2a6a, rr2() > 0.6 ? 0x221144 : 0)); b.position.set(x, h / 2, z); sc.add(b); }
        else if (kind === "underwater") { const c = new THREE.Mesh(new THREE.DodecahedronGeometry(0.6 + rr2()), mat([0xff7a8a, 0xffb36a, 0xb58cff][i % 3])); c.position.set(x, 0.4, z); sc.add(c); }
        else { const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.2, 1.2, 6), mat(0x6b4a32)); trunk.position.set(x, 0.6, z); sc.add(trunk);
          const top = new THREE.Mesh(new THREE.ConeGeometry(1.1 + rr2() * 0.7, 2.8 + rr2(), 7), mat(kind === "night" ? 0x2f6a5a : 0x3fa34a)); top.position.set(x, 2.5, z); sc.add(top); } }
      if (night && !opts.noMoon) { const moon = new THREE.Mesh(new THREE.SphereGeometry(1.6, 24, 16), new THREE.MeshBasicMaterial({ color: 0xfff3c4, fog: false })); moon.position.set(-8, 11, -25); sc.add(moon); }
      else { const sunM = new THREE.Mesh(new THREE.SphereGeometry(2, 24, 16), new THREE.MeshBasicMaterial({ color: kind === "sunset" ? 0xffb15a : 0xfff27a, fog: false })); sunM.position.set(9, 12, -30); sc.add(sunM); }
    }
    if (night || kind === "space") { const sg = new THREE.BufferGeometry(); const n = 600, arr = new Float32Array(n * 3); const r5 = rng(13); for (let i = 0; i < n; i++) { const a = r5() * TAU, b = r5() * Math.PI * 0.5, d = 70; arr[i * 3] = Math.cos(a) * Math.cos(b) * d; arr[i * 3 + 1] = Math.sin(b) * d + 2; arr[i * 3 + 2] = Math.sin(a) * Math.cos(b) * d; }
      sg.setAttribute("position", new THREE.BufferAttribute(arr, 3)); sc.add(new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xffffff, size: 0.35, fog: false }))); }
    const render = (t) => { const a = Math.sin(t * 0.12) * 0.5; cam.position.set(Math.sin(a) * 14, 4.2 + Math.sin(t * 0.3) * 0.3, Math.cos(a) * 14); cam.lookAt(0, 1.5, -2); for (const m of spin) m.rotation.y = t * 0.08; r.render(sc, cam); return canvas; };
    const dispose = () => { sc.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); }); r.dispose(); };
    return { render, dispose };
  }

  // ---------------- dialogue & captions ----------------
  // Keep only what is said: drop stage directions, labels like "Point 1:" / "Hook:", and pull "Name:" into a speaker.
  function cleanLine(raw) {
    let s = String(raw || "").replace(/\[[^\]]*\]|\([^)]*\)|\*[^*]+\*|<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    s = s.replace(/^(hook|setup|payoff|cta|intro|outro|beat\s*\d+|point\s*\d+|scene\s*\d+|line\s*\d+|vo|v\.o\.)\s*[:\-–]\s*/i, "");
    let speaker = null; const m = s.match(/^([A-Z][\w'’. ]{0,22}):\s+(.+)$/); if (m) { speaker = m[1].trim(); s = m[2]; }
    s = s.replace(/^["“'‘]+|["”'’]+$/g, "").trim();
    if (/one concrete example|shown, not told|in one sentence|\bbeat \d\b|template/i.test(s)) s = "";
    return { speaker, text: s };
  }
  const EMOJI = [[/moon|night|goodnight/, "🌙"], [/sleep|sleepy|tired|yawn|bed|dream/, "😴"], [/stars?\b|twinkl|sparkl/, "⭐"], [/love|heart|hug|kind/, "❤️"], [/happy|smile|fun|laugh|joy/, "😊"],
    [/sad|cry|tears/, "😢"], [/wow|amazing|incredible|awesome/, "🤩"], [/secret|nobody|hidden|shh/, "🤫"], [/mistake|wrong|never|stop|don'?t/, "❌"], [/money|cash|price|rich|save/, "💰"],
    [/fire|hot|viral|crazy|insane/, "🔥"], [/idea|think|smart|learn|brain/, "💡"], [/fast|quick|speed|rocket/, "🚀"], [/question|why|how|what/, "🤔"], [/eat|food|yum|cake|cookie/, "🍪"],
    [/music|song|sing/, "🎵"], [/bunny|rabbit/, "🐰"], [/cat|kitty/, "🐱"], [/bear|teddy/, "🧸"], [/owl/, "🦉"], [/fox/, "🦊"], [/dino|dragon/, "🦖"], [/robot/, "🤖"], [/tree|forest|garden/, "🌳"],
    [/sun|morning|day/, "☀️"], [/rain|cloud/, "🌧️"], [/water|ocean|sea|fish/, "🌊"], [/time|clock|today/, "⏰"], [/win|best|top|great/, "🏆"], [/look|watch|see|eyes/, "👀"], [/follow|subscribe|link|tap/, "👉"], [/yes|right|true|works/, "✅"]];
  const emojiFor = (txt) => { const s = String(txt).toLowerCase(); for (const [re, e] of EMOJI) if (re.test(s)) return e; return ""; };
  // Pages of 1-3 words; words timed by length across the line's time span.
  function pages(text, a, b) {
    const words = String(text).split(/\s+/).filter(Boolean); if (!words.length) return [];
    const wts = words.map((w) => 1 + w.replace(/[^\w]/g, "").length * 0.22 + (/[,.!?…]$/.test(w) ? 0.8 : 0)); const tot = wts.reduce((x, y) => x + y, 0);
    let t = a + 0.15; const span = Math.max(0.3, b - a - 0.35); const toks = words.map((w, i) => { const d = span * wts[i] / tot; const tok = { w, a: t, b: t + d }; t += d; return tok; });
    const out = []; let cur = [];
    toks.forEach((tk, i) => { cur.push(tk); if (cur.length >= 3 || /[,.!?…:;]$/.test(tk.w) || i === toks.length - 1) { out.push({ words: cur, a: cur[0].a, b: cur[cur.length - 1].b, emoji: emojiFor(cur.map((x) => x.w).join(" ")) }); cur = []; } });
    for (let i = 0; i < out.length - 1; i++) out[i].b = out[i + 1].a;
    out[out.length - 1].b = b; return out;
  }
  const EMOJI_FONT = '"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
  function drawCaptions(g, W, H, t, pg, o = {}) {
    if (!pg) return; const u = Math.min(W, H) / 1080; const y0 = o.y || H * 0.72; const size = Math.round((o.size || 74) * u);
    g.font = `900 ${size}px system-ui, -apple-system, "Segoe UI", sans-serif`; g.textAlign = "left"; g.textBaseline = "alphabetic"; g.lineJoin = "round";
    const gap = size * 0.28; const ws = pg.words.map((tk) => ({ ...tk, up: tk.w.toUpperCase(), width: g.measureText(tk.w.toUpperCase()).width }));
    const total = ws.reduce((x, w) => x + w.width, 0) + gap * (ws.length - 1); let x = (W - total) / 2;
    const enter = spring((t - pg.a) / 0.35);
    if (o.speaker) { g.save(); g.font = `800 ${Math.round(34 * u)}px system-ui, sans-serif`; const tw = g.measureText(o.speaker).width; const bx = W / 2 - tw / 2 - 18 * u, by = y0 - size - 62 * u;
      g.globalAlpha = Math.min(1, enter * 1.2); rr(g, bx, by, tw + 36 * u, 50 * u, 25 * u, o.speakerColor || "#9b6bff"); g.fillStyle = "#fff"; g.fillText(o.speaker, bx + 18 * u, by + 36 * u); g.restore();
      g.font = `900 ${size}px system-ui, -apple-system, "Segoe UI", sans-serif`; }
    for (const w of ws) {
      const p = spring((t - w.a) / 0.3); const active = t >= w.a && t < w.b; const sc = p <= 0 ? 0 : (0.6 + 0.4 * p) * (active ? 1.08 : 1);
      if (sc > 0) { g.save(); g.translate(x + w.width / 2, y0); g.scale(sc, sc); g.globalAlpha = Math.min(1, p * 1.5);
        g.lineWidth = size * 0.2; g.strokeStyle = "#000"; g.strokeText(w.up, -w.width / 2, 0); g.fillStyle = active ? "#FFE45E" : "#fff"; g.fillText(w.up, -w.width / 2, 0); g.restore(); }
      x += w.width + gap;
    }
    if (pg.emoji && o.emoji !== false) { const p = spring((t - pg.a - 0.1) / 0.4); if (p > 0) { g.save(); const es = Math.round(110 * u); g.font = `${es}px ${EMOJI_FONT}`; g.textAlign = "center"; g.translate(W / 2 + total / 2 + es * 0.55, y0 - size * 0.5 - Math.sin((t - pg.a) * 6) * 6 * u); g.rotate(Math.sin((t - pg.a) * 4) * 0.12); g.scale(p, p); g.fillText(pg.emoji, 0, es * 0.35); g.restore(); } }
  }
  window.MXAnim = { KINDS, cast, character, scene, sceneFor, make3D, loadThree, cleanLine, pages, drawCaptions, emojiFor, ease, spring };
})();
