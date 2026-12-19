#!/usr/bin/env node
// Thumbnail renderer: spec JSON -> PNG thumbnails (YouTube 1280x720, Shorts 1080x1920, Instagram 1080x1350)
// plus a phone-size readability sheet.  Usage: node render.mjs spec.json [more specs...]
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
let chromium;
try { ({ chromium } = createRequire(import.meta.url)("playwright")); }
catch { console.error("Playwright is missing. Run once in tools/thumbnail: npm install && npx playwright install chromium"); process.exit(1); }
const SIZES = { youtube: [1280, 720], shorts: [1080, 1920], instagram: [1080, 1350] };
const STYLES = ["bold", "bedtime", "tech", "story"];

const dataUri = (p, mime) => `data:${mime};base64,${fs.readFileSync(p).toString("base64")}`;
const mimeOf = (p) => ({ ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp",
  ".svg": "image/svg+xml" })[path.extname(p).toLowerCase()] || "image/png";
const esc = (s = "") => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

function fontFaces() {
  const f = (file, family, weight, range) =>
    `@font-face{font-family:"${family}";font-weight:${weight};font-display:block;src:url(${dataUri(path.join(HERE, "fonts", file), "font/woff2")}) format("woff2");${range ? `unicode-range:${range};` : ""}}`;
  return [
    f("Anton-latin.woff2", "Anton", 400),
    f("Montserrat-900-latin.woff2", "Montserrat", 900),
    f("Baloo2-800-latin.woff2", "Baloo 2", 800),
    f("Baloo2-800-devanagari.woff2", "Baloo 2", 800, "U+0900-097F,U+1CD0-1CF9,U+200C-200D,U+20A8,U+20B9,U+25CC,U+A830-A839,U+A8E0-A8FF"),
  ].join("\n");
}

function resolve(specDir, p) { return p ? (path.isAbsolute(p) ? p : path.join(specDir, p)) : null; }

function html(spec, w, h, specDir) {
  const style = STYLES.includes(spec.style) ? spec.style : "bold";
  const vertical = h > w * 1.1;
  const bg = resolve(specDir, spec.image);
  const subj = resolve(specDir, spec.subject);
  const accent = spec.accent || { bold: "#ffd60a", bedtime: "#ffd98a", tech: "#3cf2c4", story: "#ffb347" }[style];
  const hasDeva = /[ऀ-ॿ]/.test(spec.headline + (spec.kicker || ""));
  const display = hasDeva || style === "bedtime" || style === "story" ? '"Baloo 2"' : style === "tech" ? "Montserrat" : "Anton";
  const upper = style === "bold" || style === "tech";
  const words = esc(spec.headline).split(/\s+/);
  const hi = new Set((spec.highlight || []).map((x) => x.toLowerCase()));
  const headline = words.map((wd) => (hi.has(wd.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "")) ? `<em>${wd}</em>` : wd)).join(" ");
  const stars = style === "bedtime" ? Array.from({ length: 38 }, (_, i) => {
    const x = (i * 137.5) % 100, y = (i * 61.8) % (vertical ? 60 : 70), s = 2 + (i % 4) * 1.6, o = 0.35 + (i % 5) * 0.13;
    return `<i style="left:${x}%;top:${y}%;width:${s}px;height:${s}px;opacity:${o}"></i>`; }).join("") : "";
  const u = Math.min(w, h) / 720; // scale unit

  return `<!doctype html><html><head><meta charset="utf-8"><style>
${fontFaces()}
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:${w}px;height:${h}px;overflow:hidden}
.c{position:relative;width:100%;height:100%;overflow:hidden;font-family:${display},"Noto Sans Devanagari",sans-serif;--a:${accent};--u:${u}px}
.bg{position:absolute;inset:0;background-size:cover;background-position:center}
.shade{position:absolute;inset:0}
.text{position:absolute;display:flex;flex-direction:column;gap:calc(var(--u)*14);z-index:3}
.kicker{align-self:flex-start;font-family:${display},sans-serif;font-size:calc(var(--u)*34);padding:calc(var(--u)*6) calc(var(--u)*18);border-radius:calc(var(--u)*10);line-height:1.15;letter-spacing:.02em}
h1{font-weight:inherit;line-height:.98;${upper ? "text-transform:uppercase;" : ""}text-wrap:balance;overflow-wrap:break-word}
h1 em{font-style:normal;color:var(--a)}
.subject{position:absolute;z-index:2;object-fit:contain}
.badge{position:absolute;z-index:4;font-family:${display},sans-serif;font-size:calc(var(--u)*40);padding:calc(var(--u)*8) calc(var(--u)*22);transform:rotate(-6deg)}
/* ---------- styles ---------- */
.bold .bg{${bg ? "" : "background:linear-gradient(135deg,#ff3d3d 0%,#b5179e 55%,#3a0ca3 100%)"}}
.bold .shade{background:linear-gradient(${vertical ? "0deg" : "90deg"},rgba(0,0,0,.85) 0%,rgba(0,0,0,.45) 45%,rgba(0,0,0,0) 70%)}
.bold h1{font-family:Anton,${display},sans-serif;color:#fff;font-weight:400;-webkit-text-stroke:calc(var(--u)*3) #000;paint-order:stroke fill;text-shadow:0 calc(var(--u)*8) 0 rgba(0,0,0,.55)}
.bold h1 em{color:var(--a)}
.bold .kicker{background:var(--a);color:#111}
.bold .subject{filter:drop-shadow(0 0 0 #fff) drop-shadow(calc(var(--u)*5) 0 0 #fff) drop-shadow(calc(var(--u)*-5) 0 0 #fff) drop-shadow(0 calc(var(--u)*5) 0 #fff) drop-shadow(0 calc(var(--u)*-5) 0 #fff) drop-shadow(0 calc(var(--u)*18) calc(var(--u)*30) rgba(0,0,0,.6))}
.bold .badge{background:#e63946;color:#fff;border:calc(var(--u)*4) solid #fff;font-family:Anton,sans-serif;font-weight:400}
.bedtime .bg{${bg ? "" : "background:radial-gradient(ellipse at 75% 18%,#3b3f8f 0%,#1d1f5c 38%,#0b0d2e 100%)"}}
.bedtime .shade{background:linear-gradient(180deg,rgba(11,13,46,0) 30%,rgba(11,13,46,.75) 100%)}
.bedtime .stars i{position:absolute;border-radius:50%;background:#fff6d6;box-shadow:0 0 6px #fff6d6;z-index:1}
.bedtime .moon{position:absolute;z-index:1;border-radius:50%;background:transparent;box-shadow:calc(var(--m)*-0.28) calc(var(--m)*0.14) 0 0 #ffe08a;filter:drop-shadow(0 0 calc(var(--u)*22) rgba(255,224,138,.55))}
.bedtime .hills{position:absolute;left:-5%;right:-5%;bottom:-2%;height:${vertical ? 22 : 30}%;z-index:1;background:radial-gradient(ellipse at 30% 100%,#2c2f78 55%,transparent 56%),radial-gradient(ellipse at 80% 100%,#25286a 60%,transparent 61%)}
.bedtime h1{color:#fff7e0;text-shadow:0 0 calc(var(--u)*18) rgba(255,217,138,.55),0 calc(var(--u)*4) 0 rgba(10,10,40,.6)}
.bedtime .kicker{background:rgba(255,217,138,.18);color:#ffe9b0;border:calc(var(--u)*2) solid rgba(255,217,138,.55);border-radius:999px}
.bedtime .subject{filter:drop-shadow(0 0 calc(var(--u)*24) rgba(255,224,138,.55))}
.bedtime .badge{background:#ffd98a;color:#1d1f5c;border-radius:999px;transform:none}
.tech .bg{${bg ? "" : "background:#0a0f1c"}}
.tech .grid{position:absolute;inset:0;z-index:1;background-image:linear-gradient(rgba(60,242,196,.08) 1px,transparent 1px),linear-gradient(90deg,rgba(60,242,196,.08) 1px,transparent 1px);background-size:calc(var(--u)*48) calc(var(--u)*48);mask-image:radial-gradient(ellipse at 70% 50%,#000 30%,transparent 75%)}
.tech .glow{position:absolute;z-index:1;width:60%;height:90%;right:-10%;top:5%;background:radial-gradient(circle,rgba(60,242,196,.28),transparent 65%)}
.tech .shade{background:linear-gradient(90deg,rgba(10,15,28,.92) 0%,rgba(10,15,28,.5) 50%,rgba(10,15,28,0) 75%)}
.tech h1{color:#f2f6ff;font-weight:900;letter-spacing:-.01em}
.tech .kicker{font-family:ui-monospace,Menlo,monospace;background:transparent;color:var(--a);border:calc(var(--u)*2) solid var(--a)}
.tech .subject{filter:drop-shadow(0 0 calc(var(--u)*30) rgba(60,242,196,.45))}
.tech .badge{background:var(--a);color:#06221b;transform:none;border-radius:calc(var(--u)*8)}
.story .bg{${bg ? "" : "background:linear-gradient(160deg,#ffcf70 0%,#ff8a5b 45%,#c4456b 100%)"}}
.story .shade{background:linear-gradient(${vertical ? "0deg" : "90deg"},rgba(60,15,40,.7) 0%,rgba(60,15,40,.25) 50%,transparent 75%)}
.story .sunburst{position:absolute;inset:-50%;z-index:1;background:repeating-conic-gradient(from 0deg at 72% 45%,rgba(255,255,255,.10) 0 8deg,transparent 8deg 16deg)}
.story h1{color:#fff;text-shadow:0 calc(var(--u)*5) 0 rgba(90,20,50,.55),0 0 calc(var(--u)*30) rgba(90,20,50,.4)}
.story h1 em{color:#fff2a8}
.story .kicker{background:#fff;color:#c4456b;border-radius:999px}
.story .subject{filter:drop-shadow(0 calc(var(--u)*16) calc(var(--u)*24) rgba(90,20,50,.5))}
.story .badge{background:#fff2a8;color:#8a2346;border-radius:999px}
</style></head><body>
<div class="c ${style}">
  <div class="bg" ${bg ? `style="background-image:url(${dataUri(bg, mimeOf(bg))})"` : ""}></div>
  ${style === "bedtime" ? `<div class="stars">${stars}</div><div class="moon" style="${vertical ? `--m:${w * 0.24}px;width:${w * 0.24}px;height:${w * 0.24}px;right:${w * 0.08}px;top:${h * 0.05}px` : `--m:${h * 0.24}px;width:${h * 0.24}px;height:${h * 0.24}px;right:${w * 0.05}px;top:${h * 0.06}px`}"></div><div class="hills"></div>` : ""}
  ${style === "tech" ? `<div class="grid"></div><div class="glow"></div>` : ""}
  ${style === "story" ? `<div class="sunburst"></div>` : ""}
  <div class="shade"></div>
  ${subj ? `<img class="subject" src="${dataUri(subj, mimeOf(subj))}" style="${vertical
      ? `left:10%;width:80%;height:40%;bottom:${style === "bedtime" ? 9 : 5}%`
      : `right:2%;bottom:${style === "bedtime" ? 6 : 0}%;width:41%;height:${style === "bedtime" ? 70 : 92}%`}">` : ""}
  <div class="text" id="text" style="${vertical
      ? `left:7%;right:7%;top:${style === "bedtime" ? 22 : 8}%;height:${subj ? (style === "bedtime" ? 26 : 36) : 60}%;justify-content:flex-start`
      : `left:5%;top:9%;bottom:${style === "bedtime" ? 22 : 9}%;width:${subj ? 51 : 78}%;justify-content:center`}">
    ${spec.kicker ? `<div class="kicker">${esc(spec.kicker)}</div>` : ""}
    <h1 id="h">${headline}</h1>
  </div>
  ${spec.badge ? `<div class="badge" style="${vertical ? (style === "bedtime" ? "left:7%;top:5%" : "right:7%;top:4%") : "left:5%;bottom:7%"}">${esc(spec.badge)}</div>` : ""}
</div>
<script>
// Fit the headline: largest size that stays inside its box
document.fonts.ready.then(() => {
  const box = document.getElementById("text"), h = document.getElementById("h");
  let lo = 20, hi = ${Math.round(u * 260)};
  while (hi - lo > 1) { const m = (lo + hi) >> 1; h.style.fontSize = m + "px";
    (box.scrollHeight <= box.clientHeight + 1 && h.scrollWidth <= box.clientWidth + 1) ? lo = m : hi = m; }
  h.style.fontSize = lo + "px"; window.__fit = lo; window.__ready = true; });
</script></body></html>`;
}

async function phoneSheet(page, files, out) {
  // How the thumbnails look in a phone feed: YouTube home (~360px wide) and search/suggested (~168px).
  const cells = files.map((f) => `<figure><img src="${dataUri(f.path, "image/png")}" style="width:${f.kind === "youtube" ? 360 : 200}px"><img src="${dataUri(f.path, "image/png")}" style="width:${f.kind === "youtube" ? 168 : 96}px"><figcaption>${f.kind}</figcaption></figure>`).join("");
  await page.setViewportSize({ width: 1200, height: 800 });
  await page.setContent(`<body style="margin:0;background:#0f0f0f;font:13px sans-serif;color:#aaa;padding:20px;display:flex;flex-wrap:wrap;gap:24px;align-items:flex-start">
    <div style="width:100%;color:#fff;font-size:15px">Phone check: can you read the headline at the small size in under a second?</div>${cells}
    <style>figure{margin:0;display:flex;gap:12px;align-items:flex-end}img{border-radius:8px;display:block}figcaption{align-self:flex-start}</style></body>`);
  await page.screenshot({ path: out, fullPage: true });
}

const specs = process.argv.slice(2);
if (!specs.length) { console.error("usage: node render.mjs spec.json [...]"); process.exit(1); }
const browser = await chromium.launch();
const page = await browser.newPage();
for (const specPath of specs) {
  const spec = JSON.parse(fs.readFileSync(specPath, "utf8"));
  const specDir = path.dirname(path.resolve(specPath));
  const outDir = resolve(specDir, spec.out || "thumbnails");
  fs.mkdirSync(outDir, { recursive: true });
  const name = spec.name || path.basename(specPath, ".json");
  const made = [];
  for (const kind of spec.sizes || ["youtube"]) {
    const [w, h] = SIZES[kind] || SIZES.youtube;
    await page.setViewportSize({ width: w, height: h });
    await page.setContent(html(spec, w, h, specDir), { waitUntil: "load" });
    await page.waitForFunction(() => window.__ready === true, null, { timeout: 15000 });
    const fit = await page.evaluate(() => window.__fit);
    const file = path.join(outDir, `${name}-${kind}.png`);
    await page.screenshot({ path: file, type: "png" });
    made.push({ kind, path: file });
    const warn = fit < Math.min(w, h) * 0.075 ? "  ⚠ headline is small - shorten it (aim for 2-5 words)" : "";
    console.log(`${file}  (${w}x${h}, headline ${fit}px)${warn}`);
  }
  const sheet = path.join(outDir, `${name}-phone-check.png`);
  await phoneSheet(page, made, sheet);
  console.log(`${sheet}  (look at this before approving)`);
}
await browser.close();
