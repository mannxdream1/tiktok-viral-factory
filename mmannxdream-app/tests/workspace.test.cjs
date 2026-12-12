// MmannXdream app UI test: Shadow Command home + Summon panel, workspace (types, counts, lengths, info, built-in planner,
// in-app keys, Gemini stub), clip studio (find + render), progress page, Android bridge. Needs playwright + chromium.
const { chromium } = require("playwright");
const http = require("http"), fs = require("fs"), path = require("path");
const ROOT = process.env.WEB || path.resolve(__dirname, "../web");
const OUT = process.env.OUT || require("os").tmpdir();
const FIX = process.env.FIX || path.join(require("os").tmpdir(), "mx-fixtures");
// fixtures: a 60 s test video with three loud sections (needs ffmpeg) and matching subtitles
fs.mkdirSync(FIX, { recursive: true });
if (!fs.existsSync(FIX + "/sample.mp4")) require("child_process").execFileSync("ffmpeg", ["-loglevel", "error", "-y", "-f", "lavfi", "-i", "testsrc2=size=640x360:rate=30:duration=60", "-f", "lavfi", "-i", "sine=frequency=440:duration=60",
  "-filter_complex", "[1:a]volume='if(between(t,10,18)+between(t,30,37)+between(t,48,55),1.0,0.05)':eval=frame[a]", "-map", "0:v", "-map", "[a]", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-preset", "ultrafast", "-c:a", "aac", FIX + "/sample.mp4"]);
if (!fs.existsSync(FIX + "/long.mp4")) require("child_process").execFileSync("ffmpeg", ["-loglevel", "error", "-y", "-f", "lavfi", "-i", "testsrc2=size=320x180:rate=24:duration=720", "-f", "lavfi", "-i", "sine=frequency=330:duration=720",
  "-filter_complex", "[1:a]volume='0.06+0.94*gt(sin(t/9),0.55)':eval=frame[a]", "-map", "0:v", "-map", "[a]", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-preset", "ultrafast", "-crf", "36", "-c:a", "aac", "-b:a", "48k", FIX + "/long.mp4"]);
{ // YouTube-style auto captions: rolling two-line cues plus 10 ms refresh cues
  const T = ["so here's the thing nobody tells you", "the biggest mistake I made was this", "why does this keep happening", "here is how to fix it fast", "stop doing this right now", "the secret is actually simple", "and that changed everything", "listen to this part carefully", "the best lesson I ever learned", "thanks for watching, see you"];
  const f = (x) => `00:${String(Math.floor(x / 60)).padStart(2, "0")}:${(x % 60).toFixed(3).padStart(6, "0")}`; const out = ["WEBVTT", "Kind: captions", "Language: en", ""]; let prev = "";
  for (let t = 0, i = 0; t < 718; t += 4, i++) { const line = T[i % T.length]; out.push(`${f(t)} --> ${f(t + 3.99)} align:start position:0%`, (prev ? prev + "\n" : "") + line + "<00:00:01.000><c> ok</c>", "", `${f(t + 3.99)} --> ${f(t + 4)} align:start position:0%`, line, ""); prev = line; }
  fs.writeFileSync(FIX + "/long.en.vtt", out.join("\n")); }
for (const [n, args] of [["photo.png", ["-f", "lavfi", "-i", "testsrc2=size=640x360", "-frames:v", "1"]], ["banner.png", ["-f", "lavfi", "-i", "testsrc2=size=1600x600", "-frames:v", "1"]],
  ["small.mp4", ["-f", "lavfi", "-i", "testsrc2=size=320x180:rate=24:duration=3", "-f", "lavfi", "-i", "sine=frequency=500:duration=3", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest"]]])
  if (!fs.existsSync(FIX + "/" + n)) require("child_process").execFileSync("ffmpeg", ["-loglevel", "error", "-y", ...args, FIX + "/" + n]);
fs.writeFileSync(FIX + "/fake.png", "this is not an image");
if (!fs.existsSync(FIX + "/song.mp3")) require("child_process").execFileSync("ffmpeg", ["-loglevel", "error", "-y", "-f", "lavfi", "-i", "sine=frequency=330:duration=6", "-c:a", "libmp3lame", "-b:a", "96k", FIX + "/song.mp3"]);

{ const T = ["Welcome back everyone", "So today I want to share", "the biggest mistake I made", "nobody tells you this secret", "why does this happen?", "here is how to fix it", "and that is the truth", "stop doing this right now", "the best lesson I learned", "thanks for watching"];
  const f = (x) => `00:00:${String(Math.floor(x)).padStart(2, "0")},${String(Math.round((x % 1) * 1000)).padStart(3, "0")}`; const out = [];
  for (let i = 1, t = 0; t < 60; i++, t += 3) out.push(`${i}\n${f(t)} --> ${f(Math.min(t + 3, 59.9))}\n${T[i % T.length]}\n`); fs.writeFileSync(FIX + "/sample.srt", out.join("\n")); }
const srv = http.createServer((q, r) => { if (q.url.startsWith("/__fix/")) { const f = path.join(FIX, path.basename(q.url)); return fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { "Content-Type": "application/octet-stream" }); r.end(d); }); }
  let p = path.join(ROOT, decodeURIComponent(q.url.split("?")[0].split("#")[0])); if (p.endsWith("/")) p += "index.html";
  fs.readFile(p, (e, d) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { "Content-Type": p.endsWith(".js") ? "text/javascript" : p.endsWith(".html") ? "text/html" : "application/octet-stream" }); r.end(d); }); });
const expand = async (pg) => { if (await pg.locator("#composer.min").count()) await pg.click("#gripBtn"); };
function loudness(file) { const out = require("child_process").spawnSync("ffmpeg", ["-hide_banner", "-i", file, "-af", "volumedetect", "-vn", "-f", "null", "-"], { encoding: "utf8" }).stderr; const m = out.match(/mean_volume: (-?[\d.]+) dB/); return m ? +m[1] : -999; }
const fails = []; const ok = (c, m) => { if (!c) { fails.push(m); console.log("FAIL", m); } else console.log("ok", m); };
const QC = 'Score 9/10.\n```json\n{"product":{"product_name":"Moon","category":"kids"},"seo":{"caption":"c","hashtags":["#k"]},"variations":[{"variation_id":"A","title":"t","hook_formula":"curiosity_gap","segments":[{"start_sec":0,"end_sec":3,"segment_role":"hook","narration":"Hi","visual_type":"ai_generated","on_screen_text":"Hi","sfx_type":"none"}]}]}\n```';
const FAST = "## MISSION BRIEF\nb\n## STORY & SCRIPT\ns\n## VIDEO PROMPT ENGINEER\np\n## IMAGE & VISUALS\nv\n## SCENE & EDIT PLAN\ne\n## VOICEOVER & AUDIO\na\n## FINAL REVIEW & QC\n" + QC;
(async () => {
  // HD voice server for the voice-over checks (skipped if mxvoice isn't installed)
  const mxv = require("child_process").spawnSync("sh", ["-c", "command -v mxvoice || ls $HOME/.local/bin/mxvoice"], { encoding: "utf8" }).stdout.trim().split("\n")[0];
  const voiceSrv = mxv ? require("child_process").spawn(mxv, ["serve", "--port", "8787"], { stdio: "ignore" }) : null;
  if (voiceSrv) for (let i = 0; i < 60; i++) { try { if ((await fetch("http://127.0.0.1:8787/health")).ok) break; } catch (e) {} await new Promise((r) => setTimeout(r, 500)); }
  process.on("exit", () => voiceSrv && voiceSrv.kill());
  await new Promise((r) => srv.listen(8765, r));
  const b = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] });
  const errors = [];
  const watch = (pg) => { pg.on("pageerror", (e) => errors.push(e.message)); pg.on("console", (m) => m.type() === "error" && !/429|404|ERR_FILE_NOT_FOUND/.test(m.text()) && errors.push(m.text())); };
  const ctx = await b.newContext({ viewport: { width: 1280, height: 860 }, acceptDownloads: true });
  let calls = [], fail429 = 0;
  await ctx.route("https://generativelanguage.googleapis.com/**", async (route) => { calls.push(route.request().postDataJSON());
    if (fail429 > 0) { fail429--; return route.fulfill({ status: 429, contentType: "application/json", body: '{"error":{"message":"quota"}}' }); }
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ candidates: [{ content: { parts: [{ text: FAST }] } }] }) }); });
  const page = await ctx.newPage(); watch(page);

  // 1. Home: Shadow Command + Summon panel
  await page.goto("http://localhost:8765/index.html"); await page.waitForTimeout(600);
  ok(await page.locator("#summon").isVisible(), "home: Summon button");
  ok(await page.locator(".mx-fab").isHidden(), "home: no floating menu (panel instead)");
  await page.click("#summon"); await page.waitForTimeout(400);
  ok(await page.locator("#drawer").isVisible(), "summon opens the panel");
  ok(await page.locator("#drawer .di").count() === 17, "panel lists 17 features");
  for (const t of ["AI video workspace", "Auto-clip reels", "Video factory progress", "Global Ops globe", "Command center", "HUD and downloads"]) ok((await page.locator("#drawer").innerText()).includes(t), "panel has " + t);
  await page.screenshot({ path: OUT + "/h1-drawer.png" });
  await page.keyboard.press("Escape"); ok(await page.locator("#drawer").isHidden(), "Escape closes the panel");

  // 2. Workspace basics
  await page.goto("http://localhost:8765/workspace.html"); await page.waitForTimeout(300);
  ok(await page.locator("#kinds [data-kind]").count() === 8, "8 video types");
  ok(await page.locator(".info").count() >= 14, "info icons on features: " + await page.locator(".info").count());
  await page.click('.info[data-info="cliplen"]').catch(() => {}); // hidden for reels: open a visible one
  await page.click('.info[data-info="count"]'); ok(/How many/.test(await page.locator("#infoPop").innerText()), "info popover text");
  await page.screenshot({ path: OUT + "/w1-info.png" });
  await page.keyboard.press("Escape");
  await page.click("#guideBtn"); ok(await page.locator("#guide").isVisible(), "guide opens"); await page.click("#guideClose");
  ok((await page.locator("#modelName").innerText()) === "Built-in planner", "default model is built-in (stays in app)");

  // 3. Built-in planner: 3 reels of 45 s
  await page.fill("#optCount", "3"); await page.fill("#optLen", "45");
  await page.fill("#prompt", "Bedtime story about a sleepy moon bunny"); await page.click("#sendBtn");
  await page.waitForSelector("[data-md]", { timeout: 8000 });
  ok(await page.locator(".step.done").count() === 7, "built-in: 7 steps done");
  ok(await page.locator("#composer.min").count() === 1, "prompt box shrinks after Generate");
  ok(await page.locator("#kinds").isHidden() && await page.locator("#prompt").isVisible(), "shrunk box: one line, settings hidden");
  await page.screenshot({ path: OUT + "/w3-min.png" });
  await page.click("#gripBtn"); ok(await page.locator("#kinds").isVisible(), "arrow expands the box again");
  await page.click("#gripBtn"); ok(await page.locator("#composer.min").count() === 1, "arrow shrinks it");
  await expand(page);
  let [dl] = await Promise.all([page.waitForEvent("download"), page.click("[data-json]")]);
  let j = JSON.parse(fs.readFileSync(await dl.path(), "utf8")); ok(j.variations.length === 3, "built-in: 3 variations for 3 videos");
  ok(Math.abs(j.variations[0].segments.at(-1).end_sec - 45) < 0.2, "built-in: video length 45 s");
  await page.screenshot({ path: OUT + "/w2-builtin.png", fullPage: true });

  // 3b. Make the video: 2 reels of 8 s with an attached picture -> real videos in the viewer, no JSON on screen
  await expand(page); await page.fill("#optCount", "2"); await page.fill("#optLen", "8");
  await page.setInputFiles("#fileIn", [{ name: "bunny.png", mimeType: "image/png", buffer: fs.readFileSync(ROOT + "/icons/icon-512.png") }]); await page.waitForTimeout(300);
  await page.fill("#prompt", "Sleepy moon bunny"); await page.click("#sendBtn"); await page.locator(".run").first().locator("[data-make]").waitFor({ timeout: 8000 });
  const qcText = await page.locator(".run").first().locator(".step").last().innerText();
  ok(!/variation_id|segment_role|\{"product"/.test(qcText) && /Video script ready/.test(qcText), "QC shows 'Video script ready', not JSON code");
  ok(/your 1 picture/i.test(await page.locator(".make").first().innerText()), "uses the attached picture");
  await page.locator(".run").first().locator("[data-make]").click();
  await page.waitForSelector("#viewer[open]", { timeout: 40000 });
  ok((await page.locator("#vMeta").innerText()).startsWith("1 of 2"), "both videos made and shown in the viewer");
  ok(await page.locator("#vVideo").evaluate((v) => new Promise((r) => { if (v.readyState >= 1) r(v.duration > 6 || v.duration === Infinity); else v.onloadedmetadata = () => r(v.duration > 6 || v.duration === Infinity); })), "made video plays");
  await page.waitForTimeout(1200); await page.screenshot({ path: OUT + "/mk1-viewer.png" });
  [dl] = await Promise.all([page.waitForEvent("download"), page.click("#vSave")]); await dl.saveAs(OUT + "/made-video." + dl.suggestedFilename().split(".").pop());
  ok(fs.statSync(await dl.path()).size > 30000 && /video-1\./.test(dl.suggestedFilename()), "made video saved: " + dl.suggestedFilename());
  await page.click("#vNext"); ok((await page.locator("#vMeta").innerText()).startsWith("2 of 2"), "next video in the viewer"); await page.click("#vClose");
  await page.waitForTimeout(250); ok(await page.evaluate(() => document.activeElement && document.activeElement.id === "prompt"), "closing the viewer puts the cursor in the prompt box");
  await page.locator(".run").first().locator(".make").click({ position: { x: 5, y: 5 } }); await page.evaluate(() => document.activeElement.blur());
  await page.keyboard.type("Next idea"); ok((await page.inputValue("#prompt")).endsWith("Next idea"), "typing anywhere goes into the prompt box");
  await page.fill("#prompt", ""); await page.locator(".run").first().locator(".make [data-newprompt]").click(); await page.waitForTimeout(200);
  ok(await page.evaluate(() => document.activeElement.id === "prompt" && !document.getElementById("composer").classList.contains("min")), "New prompt opens the box and focuses it");

  // 3c. 2D cartoon with characters and dialogue-only captions (no pictures attached)
  await expand(page); await page.click('[data-kind="kids"]'); await page.fill("#optCount", "1"); await page.fill("#optLen", "10");
  await page.fill("#prompt", "A bedtime story about a sleepy bunny and the moon"); await page.click("#sendBtn"); await page.locator(".run").first().locator("[data-make]").waitFor({ timeout: 8000 });
  const kidJson = await page.evaluate(() => { const r = JSON.parse(localStorage.getItem("mx-ws:runs")).at(-1); const qc = r.steps.find((s) => s.id === "qc").text; return JSON.parse(qc.match(/```json\s*([\s\S]*?)```/)[1]); });
  ok(kidJson.cast.some((c) => c.kind === "bunny") && kidJson.cast.some((c) => c.kind === "moon"), "cast: bunny and moon from the idea");
  const says = kidJson.variations[0].segments.map((x) => x.narration).join(" | ");
  ok(!/Point \d|concrete example|shown, not told|Hook:/i.test(says) && kidJson.variations[0].segments.every((x) => x.speaker), "dialogue only, every line has a speaker: " + says.slice(0, 120));
  ok(/2D cartoon world with talking characters \(Bunny, Moon\)/.test(await page.locator(".run").first().locator(".make").innerText()), "2D look with the cast is the default");
  await page.locator(".run").first().locator("[data-make]").click(); await page.waitForSelector("#viewer[open]", { timeout: 40000 });
  [dl] = await Promise.all([page.waitForEvent("download"), page.click("#vSave")]); await dl.saveAs(OUT + "/cartoon-video." + dl.suggestedFilename().split(".").pop());
  ok(fs.statSync(await dl.path()).size > 100000, "2D cartoon video made: " + Math.round(fs.statSync(await dl.path()).size / 1024) + " KB"); await page.click("#vClose");
  ok(loudness(OUT + "/cartoon-video." + dl.suggestedFilename().split(".").pop()) > -60, "default music (lullaby for bedtime) is audible");
  // music: pick a genre, upload a track, search free music (simulated Openverse answer)
  const rm = page.locator(".run").first();
  ok(await rm.locator("[data-mkmusic] option").count() >= 15 && (await rm.locator("[data-mkmusic]").inputValue()) === "lullaby", "13 genres offered; bedtime style starts on Lullaby");
  await rm.locator("[data-mkmusic]").selectOption("lofi"); ok((await page.locator(".run").first().locator("[data-mkmusic]").inputValue()) === "lofi", "genre changed to Lo-fi");
  let fcm = page.waitForEvent("filechooser"); await page.locator(".run").first().locator("[data-mkupload]").click(); (await fcm).setFiles(FIX + "/song.mp3"); await page.waitForTimeout(600);
  ok((await page.locator(".run").first().locator("[data-mkmusic]").inputValue()) === "track", "uploaded track selected");
  await ctx.route("https://api.openverse.org/**", (route) => route.fulfill({ status: 200, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify({ results: [
    { id: "a1", title: "Night Rain", creator: "Test Artist", url: "http://localhost:8765/__fix/song.mp3", foreign_landing_url: "https://example.org/night-rain", license: "by", license_version: "4.0", license_url: "https://creativecommons.org/licenses/by/4.0/", duration: 6000, source: "jamendo" }] }) }));
  await page.locator(".run").first().locator("[data-mksearch]").click(); await page.waitForSelector(".ms-row", { timeout: 5000 });
  ok((await page.locator(".ms-row").first().innerText()).includes("CC BY 4.0"), "search results show the licence");
  await page.locator("[data-msuse]").first().click(); await page.waitForTimeout(800);
  ok(/Night Rain.*Test Artist.*CC BY 4.0/.test(await page.locator(".run").first().locator(".make").innerText()), "online track chosen, credit shown");
  await page.locator(".run").first().locator("[data-make]").click(); await page.waitForSelector("#viewer[open]", { timeout: 40000 });
  ok(/Music: "Night Rain" by Test Artist \(CC BY 4.0\)/.test(await page.locator("#vCap").innerText()), "artist credit added to the caption");
  [dl] = await Promise.all([page.waitForEvent("download"), page.click("#vSave")]); await dl.saveAs(OUT + "/track-video." + dl.suggestedFilename().split(".").pop());
  ok(loudness(OUT + "/track-video." + dl.suggestedFilename().split(".").pop()) > -40, "the chosen track plays in the video"); await page.click("#vClose");
  // voice-over: HD voices from the mxvoice server, Auto gives each character a voice
  if (voiceSrv) {
    let rv = page.locator(".run").first();
    await rv.locator("[data-mkvoice]").dispatchEvent("pointerdown"); await page.waitForTimeout(1500); rv = page.locator(".run").first();
    ok(await rv.locator("[data-mkvoice] option").count() >= 56, "voice list: No voice, Auto and 54 HD voices (" + await rv.locator("[data-mkvoice] option").count() + ")");
    ok(await rv.locator('[data-mkvoice] optgroup[label*="Hindi"]').count() === 1, "Hindi HD voices offered");
    await rv.locator("[data-mkvoice]").selectOption("auto"); await page.locator(".run").first().locator("[data-mkmusic]").selectOption("none");
    await page.locator(".run").first().locator("[data-mkvspeed]").selectOption("1.1");
    await page.locator(".run").first().locator("[data-vprev]").click(); await page.waitForFunction(() => { const b = document.querySelector(".run [data-vprev]"); return b && !b.disabled && /Preview voice/.test(b.textContent); }, null, { timeout: 30000 });
    ok(!(await page.locator(".toast").isVisible().catch(() => false)) || !/isn't running|couldn't/i.test(await page.locator(".toast").innerText()), "Preview voice plays");
    await page.locator(".run").first().locator("[data-make]").click(); await page.waitForSelector("#viewer[open]", { timeout: 120000 });
    [dl] = await Promise.all([page.waitForEvent("download"), page.click("#vSave")]); const vf = OUT + "/voice-video." + dl.suggestedFilename().split(".").pop(); await dl.saveAs(vf); await page.click("#vClose");
    ok(loudness(vf) > -35, "voice-over is audible with music off (" + loudness(vf) + " dB)");
    await page.locator(".run").first().locator("[data-mkvoice]").selectOption("none"); await page.locator(".run").first().locator("[data-mkmusic]").selectOption("lullaby");
  } else console.log("skip voice-over checks: mxvoice isn't installed");
  // run in background: leaving for Home while a video is being made doesn't stop it
  await page.locator(".run").first().locator("[data-make]").click(); await page.waitForTimeout(1500);
  await page.click('header nav.pages a[href="index.html"]'); await page.waitForTimeout(800);
  ok(page.url().endsWith("workspace.html") && await page.locator("#mx-bg").isVisible() && /index\.html$/.test(await page.locator("#mx-bg iframe").getAttribute("src")), "Home opens over the workspace while the video is made");
  ok(/\d+%/.test(await page.locator("#mx-pill").innerText()), "task dock shows progress: " + (await page.locator("#mx-pill").innerText()).replace(/\s+/g, " "));
  const fr = page.frameLocator("#mx-bg iframe"); await fr.locator("#summon, [data-summon], button:has-text('Summon')").first().waitFor({ timeout: 8000 }).catch(() => {});
  await page.waitForFunction(() => /ready/.test(document.getElementById("mx-pill").textContent), null, { timeout: 60000, polling: 500 });
  ok(!(await page.locator("#viewer[open]").count()), "finished video waits; the viewer doesn't pop over Home");
  await page.evaluate(() => { const f = document.querySelector("#mx-bg iframe").contentDocument; const a = f.createElement("a"); a.href = "workspace.html"; a.textContent = "ws"; f.body.append(a); a.click(); });
  await page.waitForSelector("#viewer[open]", { timeout: 5000 }); ok(await page.locator("#mx-bg").isHidden(), "a Workspace link inside Home returns to the running workspace and shows the new video");
  await page.click("#vClose");
  await expand(page); await page.click('[data-kind="reels"]');

  // 4. Long video 1 h 30 min
  await expand(page);
  await page.click('[data-kind="long"]'); await page.fill("#optHours", "1"); await page.fill("#optMins", "30");
  await page.fill("#prompt", "History of rockets"); await page.click("#sendBtn"); await page.waitForTimeout(1600);
  [dl] = await Promise.all([page.waitForEvent("download"), page.locator("[data-json]").first().click()]);
  j = JSON.parse(fs.readFileSync(await dl.path(), "utf8")); ok(j.variations[0].segments.at(-1).end_sec === 5400, "long video: 1 h 30 min = 5400 s");

  // 5. Validation
  await expand(page);
  await page.click('[data-kind="autoclip"]'); await page.fill("#optClipMin", "40"); await page.fill("#optClipMax", "20");
  await page.fill("#prompt", "x"); await page.click("#sendBtn"); await page.waitForTimeout(200);
  ok(/Longest clip/.test(await page.locator(".toast").innerText()), "validation message for min > max");
  ok(await page.locator("#optClipMax.bad").count() === 1, "invalid field highlighted");

  // 6. Gemini key added inside the model picker, Fast mode, 429 then retry
  await expand(page); await page.click('[data-kind="reels"]'); await page.click("#modelBtn"); await page.click('.opt[data-id="gemini"]');
  ok(await page.locator("#inkey-gemini").isVisible(), "inline key box in model picker");
  await page.fill("#inkey-gemini", "AIzaTESTKEY1234567890"); await page.click('[data-savekey="gemini"]');
  ok((await page.locator("#modelName").innerText()) === "Gemini", "Gemini selected after key saved");
  await page.click('.seg [data-mode="fast"]');
  fail429 = 1; await page.fill("#prompt", "Product ad for a bottle"); await page.click("#sendBtn");
  await page.waitForFunction(() => MXTasks.all().some((t) => t.kind === "plan" && t.state === "waiting"), null, { timeout: 5000, polling: 200 });
  ok(/Free limit reached/.test((await page.evaluate(() => MXTasks.all().filter((t) => t.kind === "plan").pop().msg))), "429: the task waits and says why");
  await page.waitForFunction(() => MXTasks.all().filter((t) => t.kind === "plan").pop().state === "done", null, { timeout: 40000, polling: 500 });
  ok(await page.locator(".run").first().locator(".step.done").count() === 7, "429: it tries again by itself and the Gemini fast run finishes");
  ok(!calls.some((c) => JSON.stringify(c).includes("chatgpt.com")), "no other app opened");

  // YouTube link without a file gets a clear message
  await expand(page); await page.click('[data-kind="autoclip"]'); await page.fill("#prompt", "https://www.youtube.com/live/abc create 10 reels"); await page.click("#sendBtn"); await page.waitForTimeout(150);
  ok(/Video links work in the MmannXdream app for Mac and Windows/.test(await page.locator(".toast").innerText()), "YouTube link explained on web/phone");
  // ChatGPT-style answer with bold numbered headings is split into the 7 steps
  await page.click('[data-kind="reels"]'); await page.click("#modelBtn"); await page.click('.opt[data-id="chatgpt"]');
  await ctx.route("https://chatgpt.com/**", (r) => r.fulfill({ status: 200, contentType: "text/html", body: "ok" }));
  await page.fill("#prompt", "Product ad"); const [pop] = await Promise.all([ctx.waitForEvent("page"), page.click("#sendBtn")]); await pop.close();
  await page.locator(".handoff textarea").fill("Here you go!\n\n**1. Mission Brief**\nb\n\n**2. Story & Script:**\ns\n\n### Video Prompts\np\n\nIMAGE & VISUALS\nv\n\n**Edit plan**\ne\n\n## Voiceover and audio\na\n\n**Final review & QC**\n" + QC);
  await page.click("[data-paste]"); await page.waitForTimeout(200);
  ok(await page.locator(".run").first().locator(".step.done").count() === 7, "ChatGPT-style headings parsed into 7 steps");
  // A refusal-style answer: one clear note, not six errors; the built-in planner fills the rest
  await page.fill("#prompt", "Clip this https://www.youtube.com/live/abc"); const [pop2] = await Promise.all([ctx.waitForEvent("page"), page.click("#sendBtn")]); await pop2.close();
  await page.locator(".handoff textarea").fill("I can't access YouTube links or watch videos. If you share the transcript, I can help pick moments."); await page.click("[data-paste]"); await page.waitForTimeout(200);
  const r0 = page.locator(".run").first();
  ok(await r0.locator(".step.error").count() === 0 && await r0.locator(".step.skipped").count() === 6, "refusal: no red errors, 6 steps 'not in the answer'");
  ok(/wasn't split into the team's sections/.test(await r0.innerText()), "refusal: one clear explanation");
  await r0.locator("[data-fill]").click(); ok(await r0.locator(".step.done").count() === 7, "fill the rest with the built-in planner");
  await page.click("#modelBtn"); await page.click('.opt[data-id="builtin"]');
  // Runs saved by older versions with the old error are shown the new way
  await page.evaluate(() => { const runs = JSON.parse(localStorage.getItem("mx-ws:runs") || "[]"); runs.push({ id: "old1", prompt: "old run", opts: { dur: "30", aspect: "9:16", res: "1080p", style: "Cinematic", lang: "English" }, route: "chatgpt", routeName: "ChatGPT", mode: "fast", supreme: "MmannXdream", files: [], created: Date.now(), handoff: true,
    steps: ["brief", "script", "prompts", "visuals", "edit", "voice", "qc"].map((id, i) => i ? { id, status: "error", text: "", error: "The answer didn't use the team's section headings, so it's all under Mission brief. Retry, or switch to Full team." } : { id, status: "done", text: "Sorry, I can't open links." }) }); localStorage.setItem("mx-ws:runs", JSON.stringify(runs)); });
  await page.reload(); await page.waitForTimeout(300);
  ok(await page.locator("#run-old1 .step.error").count() === 0 && /wasn't split/.test(await page.locator("#run-old1").innerText()), "old saved runs migrate to the clear note");
  await page.locator("#run-old1 [data-remove]").click();
  // 7. Clip studio: transcript method, then render one clip
  await expand(page);
  await page.click('[data-kind="autoclip"]'); await page.fill("#optClipCount", "3"); await page.fill("#optClipMin", "5"); await page.fill("#optClipMax", "8");
  await page.setInputFiles("#fileIn", [FIX + "/sample.mp4", FIX + "/sample.srt"]); await page.waitForTimeout(500);
  ok(/on device/.test(await page.locator(".file").first().innerText()), "15 MB video kept on device");
  await page.fill("#prompt", ""); await page.click("#sendBtn");
  await page.waitForSelector(".clip", { timeout: 20000 });
  ok(await page.locator(".clip").count() === 3, "found 3 clips");
  const lens = await page.locator(".clip .len").allInnerTexts(); ok(lens.every((t) => { const n = parseInt(t); return n >= 5 && n <= 8; }), "clip lengths within 5–8 s: " + lens.join(","));
  ok((await page.locator(".run .orch").first().innerText()).includes("from the transcript"), "subtitles used to find moments");
  await page.waitForFunction(() => document.querySelectorAll(".team .ag2.done").length === 5, null, { timeout: 15000 });
  ok(true, "edit team: all 5 agents finished");
  ok(await page.locator(".clip .capline").count() === 3, "edit team wrote a caption + hashtags for every clip");
  ok(await page.locator(".clip .qc").count() === 3, "QC reviewer checked every clip");
  ok((await page.locator('[data-t="1"]').inputValue()).length > 0, "hook writer filled the hook titles");
  await page.selectOption('.stylerow select[data-style="caption"]', "box"); await page.locator('.stylerow input[data-style="bar"]').check();
  ok((await page.evaluate(() => JSON.parse(localStorage.getItem("mx-ws:runs")).at(-1).style.caption)) === "box", "style choices saved");
  await page.screenshot({ path: OUT + "/c1-found.png", fullPage: true });
  await page.locator('[data-on="1"]').uncheck(); await page.locator('[data-on="2"]').uncheck();
  await page.locator('[data-t="0"]').fill("THE BIGGEST MISTAKE"); await page.locator('[data-t="0"]').dispatchEvent("change");
  await page.click("[data-render]");
  await page.waitForSelector('[data-save="0"]', { timeout: 30000 });
  await page.waitForSelector("#viewer[open]", { timeout: 5000 });
  ok((await page.locator("#vTitle").innerText()) === "THE BIGGEST MISTAKE", "viewer opens by itself when the reel is done");
  ok(await page.locator("#vVideo").evaluate((v) => !!v.src && v.src.startsWith("blob:")), "viewer plays the rendered reel");
  ok(/\d+ s · 9:16/.test(await page.locator("#vMeta").innerText()), "viewer shows length and format");
  ok(await page.locator("#vFull").isVisible() && await page.locator("#vPip").count() === 1, "viewer has Full screen and Picture-in-picture");
  await page.waitForTimeout(600); await page.screenshot({ path: OUT + "/v1-viewer.png" });
  [dl] = await Promise.all([page.waitForEvent("download"), page.click("#vSave")]); ok(dl.suggestedFilename().endsWith("clip-1." + dl.suggestedFilename().split(".").pop()), "Save from the viewer");
  await page.click("#vClose"); await page.click('[data-watch="0"]'); ok(await page.locator("#viewer[open]").count() === 1, "Watch reopens the viewer"); await page.click("#vClose");
  [dl] = await Promise.all([page.waitForEvent("download"), page.click('[data-save="0"]')]);
  await dl.saveAs(OUT + "/clip-out." + dl.suggestedFilename().split(".").pop()); const size = fs.statSync(await dl.path()).size; ok(size > 20000, "rendered clip saved, " + Math.round(size / 1024) + " KB, " + dl.suggestedFilename());
  await page.screenshot({ path: OUT + "/c2-rendered.png", fullPage: true });
  [dl] = await Promise.all([page.waitForEvent("download"), page.locator("[data-plan]").first().click()]);
  const plan = JSON.parse(fs.readFileSync(await dl.path(), "utf8")); ok(plan.clips.length === 1 && plan.clips[0].hook_text === "THE BIGGEST MISTAKE", "clip plan JSON for the video factory");
  // audio method (no subtitles)
  await expand(page); await page.setInputFiles("#fileIn", [FIX + "/sample.mp4"]); await page.fill("#optClipMin", "6"); await page.fill("#optClipMax", "9"); await page.click("#sendBtn");
  await page.waitForFunction(() => document.querySelector(".run .orch")?.textContent.includes("audio energy"), null, { timeout: 30000 });
  const starts = await page.locator(".run").first().locator('[data-a]').evaluateAll((els) => els.map((e) => e.value));
  ok(starts.length === 3, "audio method found 3 clips: " + starts.join(" "));
  const loud = starts.map((v) => { const [m, s] = v.split(":"); return +m * 60 + +s; }).filter((t) => (t >= 8 && t <= 19) || (t >= 28 && t <= 38) || (t >= 46 && t <= 56));
  ok(loud.length >= 2, "audio method picks the loud sections");

  // 8. Progress page
  await page.goto("http://localhost:8765/progress.html"); await page.waitForTimeout(300);
  ok(+(await page.locator("#tVideos").innerText()) >= 7, "progress: videos planned counted");
  ok(+(await page.locator("#tRendered").innerText()) === 1, "progress: 1 clip rendered");
  await page.screenshot({ path: OUT + "/p1-progress.png", fullPage: true });
  // Summon stats reflect the work
  await page.goto("http://localhost:8765/index.html"); await page.click("#summon"); await page.waitForTimeout(300);
  ok((await page.locator("#stClips").innerText()) === "6", "panel stats: clips found");

  // 8b. YouTube link in the desktop app (yt-dlp simulated): 10 one-minute reels from YouTube captions
  const dk = await b.newContext({ viewport: { width: 1280, height: 860 }, acceptDownloads: true });
  await dk.addInitScript(() => { let prog = null; window.MXDesktop = { ytCheck: async () => ({ ytdlp: true, ffmpeg: true, platform: "darwin" }), onYtProgress: (fn) => { prog = fn; return () => (prog = null); },
    ytFetch: async (url) => { window.__ytUrl = url; for (const p of [5, 40, 80, 99]) { prog && prog(p, "Downloading"); await new Promise((r) => setTimeout(r, 80)); }
      return { title: "My Live Stream", videoPath: "/tmp/mx-yt-1/video.mp4", size: 1, subs: await (await fetch("/__fix/long.en.vtt")).text(), dir: "/tmp/mx-yt-1" }; },
    ytRead: async () => new Uint8Array(await (await fetch("/__fix/long.mp4")).arrayBuffer()), ytDone: async () => {}, ytCancel: async () => {} }; });
  const dp = await dk.newPage(); watch(dp); await dp.goto("http://localhost:8765/workspace.html#autoclip"); await dp.waitForTimeout(300);
  await dp.selectOption("#optCType", "minute"); await dp.fill("#optClipCount", "10");
  ok((await dp.inputValue("#optClipMin")) === "50" && (await dp.inputValue("#optClipMax")) === "60", "1-minute preset sets 50–60 s");
  await dp.fill("#prompt", "https://www.youtube.com/live/ipZCIW7DNJo?si=x viral moments"); await dp.click("#sendBtn");
  await dp.waitForSelector(".clip", { timeout: 60000 });
  ok((await dp.evaluate(() => window.__ytUrl)) === "https://www.youtube.com/live/ipZCIW7DNJo?si=x", "link passed to yt-dlp");
  const lens2 = await dp.locator(".clip .len").allInnerTexts();
  ok(lens2.length === 10, "10 reels found from the link: " + lens2.length);
  ok(lens2.every((t) => { const n = parseInt(t); return n >= 50 && n <= 60; }), "every reel is 50–60 s: " + lens2.join(","));
  ok(/from the transcript/.test(await dp.locator(".run .orch").first().innerText()), "YouTube captions used to find moments");
  const hooks = await dp.locator("[data-t]").evaluateAll((els) => els.map((e) => e.value));
  ok(hooks.every((h) => h && !/ ok$/.test(h)), "caption text cleaned (no timing tags)");
  await dp.screenshot({ path: OUT + "/y1-link-clips.png", fullPage: true });
  for (let i = 1; i < 10; i++) await dp.locator(`[data-on="${i}"]`).uncheck();
  await dp.click("[data-render]"); await dp.waitForSelector('[data-save="0"]', { timeout: 90000 }); await dp.waitForSelector("#viewer[open]", { timeout: 5000 });
  ok(true, "rendered a 1-minute reel from the link");
  await dk.close();

  // 8c. Whole-app sweep: every page loads without errors, local links resolve, nothing scrolls sideways on a phone
  const PAGES = ["index.html", "workspace.html", "progress.html", "downloads.html", "library.html", "upscaler.html", "globe.html", "hud.html", "command.html", "connectors.html", "install.html", "shadow.html"];
  const sw = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const spg = await sw.newPage(); const sweepErr = []; spg.on("pageerror", (e) => sweepErr.push(spg.url() + ": " + e.message)); spg.on("console", (m) => m.type() === "error" && !/429|ERR_ABORTED/.test(m.text()) && sweepErr.push(spg.url() + ": " + m.text()));
  const missing = new Set();
  for (const u of PAGES) { await spg.goto("http://localhost:8765/" + u); await spg.waitForTimeout(700);
    if (u !== "shadow.html") ok(await spg.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), "phone: no sideways scroll on " + u);
    for (const h of await spg.evaluate(() => [...document.querySelectorAll("a[href]")].map((a) => a.getAttribute("href")))) { const f = h.split("#")[0]; if (f && !/^(https?:|mailto:|data:|blob:|#)/.test(h) && !fs.existsSync(path.join(ROOT, f))) missing.add(u + " → " + h); } }
  ok(missing.size === 0, "all local links resolve " + [...missing].join(", "));
  ok(sweepErr.length === 0, "no errors on any page: " + sweepErr.join(" | "));
  await sw.close();

  // 8d. Profile settings: gear next to the name, upload + crop + save, validation
  const pc = await b.newContext({ viewport: { width: 1280, height: 860 }, acceptDownloads: true }); const pp = await pc.newPage(); watch(pp);
  await pp.goto("http://localhost:8765/index.html"); await pp.click("#summon"); await pp.waitForTimeout(300);
  ok(await pp.locator("#dProfile").isVisible(), "profile gear next to the name");
  await pp.click("#dProfile"); ok(await pp.locator("#pf[open]").count() === 1, "profile settings open");
  let fc = pp.waitForEvent("filechooser"); await pp.click("#pfAvUp"); (await fc).setFiles(ROOT + "/icons/favicon-32.png"); await pp.waitForTimeout(500);
  ok(/at least 200 × 200/.test(await pp.locator("#pfMsg").innerText()), "too-small picture rejected with a clear message");
  fc = pp.waitForEvent("filechooser"); await pp.click("#pfAvUp"); (await fc).setFiles(FIX + "/fake.png"); await pp.waitForTimeout(400);
  ok(/JPG, PNG or WebP/.test(await pp.locator("#pfMsg").innerText()), "non-image rejected even with a .png name");
  fc = pp.waitForEvent("filechooser"); await pp.click("#pfAvUp"); (await fc).setFiles(ROOT + "/icons/icon-512.png"); await pp.locator("#pfCrop:not([hidden])").waitFor();
  const cvb = await pp.locator("#pfCv").boundingBox(); await pp.mouse.move(cvb.x + cvb.width / 2, cvb.y + cvb.height / 2); await pp.mouse.down(); await pp.mouse.move(cvb.x + cvb.width / 2 - 40, cvb.y + cvb.height / 2); await pp.mouse.up();
  await pp.fill("#pfZoom", "1.6"); await pp.locator("#pfZoom").dispatchEvent("input"); await pp.click("#pfCropOk");
  ok((await pp.locator("#pfAv").getAttribute("style") || "").includes("data:image/jpeg"), "cropped picture shows in the preview");
  fc = pp.waitForEvent("filechooser"); await pp.click("#pfBnUp"); (await fc).setFiles(FIX + "/banner.png"); await pp.locator("#pfCrop:not([hidden])").waitFor(); await pp.click("#pfCropOk");
  await pp.screenshot({ path: OUT + "/pf1-settings.png" });
  await pp.click("#pfCancel"); ok(!(await pp.evaluate(() => localStorage.getItem("mx-profile-avatar"))), "Cancel keeps nothing");
  await pp.click("#dProfile"); fc = pp.waitForEvent("filechooser"); await pp.click("#pfAvUp"); (await fc).setFiles(ROOT + "/icons/icon-512.png"); await pp.locator("#pfCrop:not([hidden])").waitFor(); await pp.click("#pfCropOk");
  fc = pp.waitForEvent("filechooser"); await pp.click("#pfBnUp"); (await fc).setFiles(FIX + "/banner.png"); await pp.locator("#pfCrop:not([hidden])").waitFor(); await pp.click("#pfCropOk"); await pp.click("#pfSave");
  ok(await pp.evaluate(() => { const a = localStorage.getItem("mx-profile-avatar"), bn = localStorage.getItem("mx-profile-banner"); return !!a && !!bn && document.getElementById("dAv").classList.contains("img"); }), "Save stores picture + banner and shows them");
  await pp.reload(); await pp.click("#summon"); await pp.waitForTimeout(400); ok(await pp.evaluate(() => document.getElementById("dAv").style.backgroundImage.includes("data:image")), "profile picture kept after reload");
  await pp.screenshot({ path: OUT + "/pf2-panel.png" });
  await pp.click("#dProfile"); await pp.click("#pfAvRm"); await pp.click("#pfSave"); ok(!(await pp.evaluate(() => localStorage.getItem("mx-profile-avatar"))), "Remove + Save clears the picture");
  // 8e. File library: folders and files
  await pp.goto("http://localhost:8765/library.html"); await pp.waitForTimeout(300);
  await pp.click("#newFolder"); await pp.fill("#nameIn", "Reels"); await pp.click("#nameOk"); await pp.waitForTimeout(200);
  ok(await pp.locator(".card.folder").count() === 1, "new folder created");
  await pp.click("#newFolder"); await pp.fill("#nameIn", "reels"); await pp.click("#nameOk"); await pp.waitForTimeout(200); ok(/already here/.test(await pp.locator(".toast").innerText()), "duplicate folder name refused");
  await pp.locator(".card.folder [data-open]").first().click(); await pp.waitForTimeout(200);
  await pp.setInputFiles("#upIn", [FIX + "/photo.png", FIX + "/small.mp4"]); await pp.waitForTimeout(600);
  ok(await pp.locator(".card:not(.folder)").count() === 2, "uploaded 2 files into the folder");
  ok((await pp.locator("#crumbs").innerText()).includes("Reels"), "breadcrumb shows the folder");
  await pp.screenshot({ path: OUT + "/lib1.png" });
  await pp.locator("[data-rn]").first().click(); await pp.fill("#nameIn", "renamed-clip.mp4"); await pp.click("#nameOk"); await pp.waitForTimeout(200);
  ok((await pp.locator(".card:not(.folder) .nm").allInnerTexts()).includes("renamed-clip.mp4"), "file renamed");
  [dl] = await Promise.all([pp.waitForEvent("download"), pp.locator("[data-dl]").first().click()]); ok(fs.statSync(await dl.path()).size > 1000, "file downloads from the library");
  await pp.locator("[data-mv]").first().click(); await pp.click(".mx-pick [data-ok]"); await pp.waitForTimeout(300);
  ok(await pp.locator(".card:not(.folder)").count() === 1, "file moved out to the top level");
  await pp.click('[data-go=""]'); await pp.waitForTimeout(200); await pp.locator("[data-delf]").click(); await pp.click("#cfYes"); await pp.waitForTimeout(300);
  ok(await pp.locator(".card.folder").count() === 0 && await pp.locator(".card").count() === 1, "folder and its contents deleted, moved file kept");
  // 8f. Upscaler: image to 1080p with before/after, download, save to library; video to 1080p
  await pp.goto("http://localhost:8765/upscaler.html"); await pp.waitForTimeout(300);
  await pp.setInputFiles("#fileIn", FIX + "/fake.png"); await pp.waitForTimeout(300); ok(/isn't a supported image or video/.test(await pp.locator("#pickErr").innerText()), "upscaler rejects a fake image");
  await pp.setInputFiles("#fileIn", FIX + "/photo.png"); await pp.locator("#step2:not([hidden])").waitFor();
  ok((await pp.locator("#info").innerText()).includes("640 × 360"), "shows original dimensions");
  ok((await pp.locator("#res").innerText()).includes("1920 × 1080") && (await pp.locator("#res").innerText()).includes("7680 × 4320"), "shows output sizes for 1080p, 4K and 8K");
  await pp.check('input[value="1080p"]'); await pp.click("#start"); await pp.locator("#step4:not([hidden])").waitFor({ timeout: 30000 });
  ok((await pp.locator("#outInfo").innerText()).includes("1920 × 1080"), "image upscaled to 1920 × 1080 (aspect kept)");
  ok(await pp.locator("#cmp").count() === 1, "before/after comparison shown");
  await pp.screenshot({ path: OUT + "/up1.png", fullPage: true });
  [dl] = await Promise.all([pp.waitForEvent("download"), pp.click("#download")]); await dl.saveAs(OUT + "/up-out.png");
  const pngDims = (buf) => [buf.readUInt32BE(16), buf.readUInt32BE(20)]; ok(pngDims(fs.readFileSync(OUT + "/up-out.png")).join("x") === "1920x1080" && /-1080p\.png$/.test(dl.suggestedFilename()), "downloaded file is 1920×1080: " + dl.suggestedFilename());
  await pp.click("#toLib"); await pp.click(".mx-pick [data-ok]"); await pp.waitForTimeout(300); ok(/Saved to your library/.test(await pp.locator(".toast").innerText()), "saved to the library");
  // 8g. My downloads: everything downloaded is listed, newest first; downloading again moves it back to the top
  await pp.goto("http://localhost:8765/downloads.html"); await pp.waitForTimeout(400);
  let names = await pp.locator(".item .nm").allInnerTexts(); const countBefore = names.length;
  ok(names.length >= 2 && /-1080p\.png$/.test(names[0]), "latest download is first: " + names.slice(0, 3).join(", "));
  ok((await pp.locator(".item").first().innerText()).includes("LATEST") || (await pp.locator(".item .tag").first().innerText()) === "Latest", "newest is marked Latest");
  const older = names[names.length - 1];
  [dl] = await Promise.all([pp.waitForEvent("download"), pp.locator("[data-again]").last().click()]); await pp.waitForTimeout(400);
  const before = (await pp.locator(".item .nm").allInnerTexts()).length; names = await pp.locator(".item .nm").allInnerTexts(); ok(names[0] === older && names.length === countBefore, "downloading again moves it to the top without a duplicate");
  await pp.click('[data-f="image"]'); await pp.waitForTimeout(300); ok((await pp.locator(".item .nm").allInnerTexts()).every((n) => /\.(png|jpe?g|webp)$/.test(n)), "filter shows only images"); await pp.click('[data-f="all"]');
  await pp.screenshot({ path: OUT + "/dl1.png" });
  await pp.goto("http://localhost:8765/upscaler.html"); await pp.waitForTimeout(300);
  await pp.click("#again").catch(() => {}); await pp.setInputFiles("#fileIn", FIX + "/small.mp4"); await pp.locator("#step2:not([hidden])").waitFor();
  ok((await pp.locator("#info").innerText()).includes("0:03"), "shows video duration");
  await pp.check('input[value="1080p"]'); await pp.click("#start"); await pp.locator("#step4:not([hidden])").waitFor({ timeout: 40000 });
  ok((await pp.locator("#outInfo").innerText()).includes("1920 × 1080"), "video upscaled to 1920 × 1080");
  await pc.close();

  // 8b. Templates, filters, brand kit, website, filters page
  const tc = await b.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true });
  const tp = await tc.newPage(); watch(tp); await tp.goto("http://localhost:8765/workspace.html"); await tp.waitForTimeout(300);
  await tp.click("#tplBtn"); await tp.waitForTimeout(300); ok(await tp.locator("#galGrid .tcard").count() >= 12, "templates gallery lists all templates");
  await tp.click('#galTabs [data-cat="marketing"]'); ok(await tp.locator("#galGrid .tcard").count() >= 5, "Marketing tab filters cards");
  await tp.click('#galTabs [data-cat="all"]'); await tp.click('[data-tpl="editorial"]'); await tp.waitForTimeout(300);
  ok((await tp.locator("#tplChip").innerText()).includes("Editorial") && (await tp.inputValue("#optLen")) === "60", "template sets chip and length");
  ok(/brand positioning/.test(await tp.getAttribute("#prompt", "placeholder")), "template hint shown in the prompt box");
  await tp.fill("#optLen", "10"); await tp.fill("#prompt", "4 rules of brand positioning"); await tp.click("#sendBtn"); await tp.locator(".run [data-make]").first().waitFor({ timeout: 10000 });
  const tr = tp.locator(".run").first(); ok((await tr.locator("[data-mklook]").inputValue()) === "motion", "editorial template picks the motion-graphics look");
  ok(await tr.locator("[data-mkfilter] option").count() >= 18, "filter list has 18 looks");
  await tr.locator("[data-mkfilter]").selectOption("vintage"); await tr.locator("[data-make]").click(); await tp.waitForSelector("#viewer[open]", { timeout: 90000 });
  let [tdl] = await Promise.all([tp.waitForEvent("download"), tp.click("#vSave")]); ok(fs.statSync(await tdl.path()).size > 100000, "motion video with vintage filter made");
  ok(await tp.locator("#vHead").isVisible(), "viewer has the Headline button");
  await tp.click("#vHead"); ok(await tp.locator("#headDlg").isVisible(), "headline dialog opens"); await tp.click("#hdCancel");
  ok(await tp.evaluate(() => MXMake.cleanHead("30 s)") === "" && MXMake.cleanHead("Bunny and Moon (30 s)") === "Bunny and Moon" && MXMake.cleanHead("The 60s were wild") === "The 60s were wild"), "auto headline drops lengths like (30 s)");
  await tp.click("#vClose");
  await tr.locator("[data-mkhead]").selectOption("custom"); ok(await tp.evaluate(() => !!document.activeElement.dataset.mkheadtext), "My own headline focuses the text box");
  await tp.keyboard.press("Control+A"); await tp.keyboard.type("My headline"); ok((await tr.locator("[data-mkheadtext]").inputValue()) === "My headline", "own headline typed");
  await tr.locator("[data-mkhead]").selectOption("off"); ok((await tr.locator("[data-mkhead]").inputValue()) === "off", "headline can be turned off");
  await expand(tp); await tp.click("#tplBtn"); await tp.click('#galTabs [data-cat="apps"]'); await tp.click('[data-tpl="brandkit"]'); await tp.fill("#bkName", "Test Brand"); await tp.waitForTimeout(300);
  [tdl] = await Promise.all([tp.waitForEvent("download"), tp.click("#bkPng")]); ok(/\.png$/.test(tdl.suggestedFilename()) && fs.statSync(await tdl.path()).size > 20000, "brand board PNG downloads");
  await tp.click("#bkWeb"); await tp.fill("#wsLink", "javascript:alert(1)"); await tp.waitForTimeout(500);
  [tdl] = await Promise.all([tp.waitForEvent("download"), tp.click("#wsDl")]); const site = fs.readFileSync(await tdl.path(), "utf8");
  ok(site.includes("Test Brand") && !site.includes("javascript:"), "website downloads and blocks unsafe links");
  await tp.click("#wsClose");
  await tp.goto("http://localhost:8765/filters.html"); await tp.waitForTimeout(300);
  await tp.setInputFiles("#fileIn", FIX + "/photo.png"); await tp.waitForSelector("#fgrid button", { timeout: 8000 });
  ok(await tp.locator("#fgrid button").count() === 18, "filters page shows 18 filters");
  await tp.click('[data-f="tealorange"]'); await tp.click("#apply"); await tp.waitForSelector("#step4:not([hidden])", { timeout: 15000 });
  ok((await tp.locator("#result .note").innerText()).includes("640 × 360"), "image filtered, size kept");
  await tp.setInputFiles("#fileIn", FIX + "/small.mp4"); await tp.waitForSelector("#fgrid button", { timeout: 15000 }); await tp.click('[data-f="vhs"]'); await tp.click("#apply");
  await tp.waitForSelector("#step4:not([hidden])", { timeout: 90000 }); ok(/\.(mp4|webm)/.test(await tp.locator("#result .note").innerText()), "video filtered");
  await tc.close();

  // 9. Mobile layout
  const m = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const mp = await m.newPage(); watch(mp);
  for (const u of ["index.html", "workspace.html", "progress.html", "filters.html", "deck.html", "analytics.html"]) { await mp.goto("http://localhost:8765/" + u); await mp.waitForTimeout(400);
    ok(await mp.evaluate(() => document.documentElement.scrollWidth <= 390), "no sideways scroll on phone: " + u); }
  await mp.goto("http://localhost:8765/index.html"); await mp.waitForTimeout(400); await mp.click("#summon"); await mp.waitForTimeout(400);
  await mp.screenshot({ path: OUT + "/m1-drawer.png" });
  await mp.goto("http://localhost:8765/workspace.html#autoclip"); await mp.waitForTimeout(400);
  ok((await mp.locator('[data-kind="autoclip"]').getAttribute("aria-checked")) === "true", "#autoclip link opens clip mode");
  await mp.screenshot({ path: OUT + "/m2-workspace.png" });
  await mp.click("#modelBtn"); await mp.waitForTimeout(200); await mp.screenshot({ path: OUT + "/m3-models.png" });
  const bb = await mp.locator("#modelPop").boundingBox(); ok(bb.x >= 0 && bb.x + bb.width <= 390 && bb.y >= 0, "model picker fits phone");

  // 10. Android bridge (simulated)
  const an = await b.newContext({ viewport: { width: 390, height: 844 } });
  await an.addInitScript(() => { window.__calls = [];
    window.MXNative = { speechAvailable: () => true,
      startSpeech: (l) => { __calls.push(["start", l]); const n = __calls.filter((c) => c[0] === "start").length; setTimeout(() => window.__mxNative("start", ""), 10);
        if (n === 1) { setTimeout(() => window.__mxNative("partial", "a sleepy"), 30); setTimeout(() => { window.__mxNative("final", "a sleepy bunny"); window.__mxNative("end", ""); }, 60); }
        if (n === 2) setTimeout(() => window.__mxNative("partial", "under the moon"), 30); },
      stopSpeech: () => { __calls.push(["stop"]); setTimeout(() => { window.__mxNative("final", "under the moon"); window.__mxNative("end", ""); }, 20); },
      saveFile: (n) => { __calls.push(["save", n]); return "Downloads/MmannXdream/" + n; }, copy: () => true, share: (t) => __calls.push(["share", t]),
      saveStart: () => "x1", saveAppend: () => true, saveFinish: () => "Movies/MmannXdream/clip.mp4", pipAvailable: () => true, enterPip: () => __calls.push(["pip"]) }; });
  const ap = await an.newPage(); watch(ap); await ap.goto("http://localhost:8765/workspace.html");
  await ap.click("#micBtn"); await ap.waitForTimeout(200); await ap.click("#liveStop"); await ap.waitForTimeout(200);
  ok((await ap.inputValue("#prompt")).trim() === "a sleepy bunny under the moon", "Android: live voice typing");
  await ap.click("#sendBtn"); await ap.waitForSelector("[data-md]", { timeout: 5000 }); await ap.click("[data-md]");
  ok(/Saved to Downloads/.test(await ap.locator(".toast").innerText()), "Android: saved to Downloads");

  ok(errors.length === 0, "no page errors: " + errors.join(" | "));
  await b.close(); srv.close();
  console.log(fails.length ? `\n${fails.length} FAILED` : "\nALL PASSED");
  process.exit(fails.length ? 1 : 0);
})().catch((e) => { console.log("CRASH", e.message.split("\n").slice(0, 6).join(" / ")); process.exit(2); });
