// Background tasks test (tasks.js): videos, filters and plans keep running while other pages are open; pause, resume,
// cancel, queue, double clicks, reload + resume, kept results, offline and refused-key handling; desktop, tablet, phone.
// Run: node tests/tasks.test.cjs   (needs playwright + chromium; fixtures from workspace.test.cjs in $FIX)
const { chromium, devices } = require("playwright");
const http = require("http"), fs = require("fs"), path = require("path");
const ROOT = process.env.WEB || path.resolve(__dirname, "../web");
const FIX = process.env.FIX || path.join(require("os").tmpdir(), "mx-fixtures");
const OUT = process.env.OUT || require("os").tmpdir();
if (!fs.existsSync(FIX + "/small.mp4")) { fs.mkdirSync(FIX, { recursive: true }); require("child_process").execFileSync("ffmpeg", ["-loglevel", "error", "-y", "-f", "lavfi", "-i", "testsrc2=size=320x180:rate=24:duration=3", "-f", "lavfi", "-i", "sine=frequency=500:duration=3", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", FIX + "/small.mp4"]); }
const TYPES = { ".js": "text/javascript", ".html": "text/html", ".webmanifest": "application/json", ".png": "image/png", ".svg": "image/svg+xml" };
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0].split("#")[0]); if (p === "/") p = "/index.html"; p = path.join(ROOT, p);
  fs.readFile(p, (e, d) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { "Content-Type": (TYPES[path.extname(p)] || "application/octet-stream") + "; charset=utf-8" }); r.end(d); }); });
const PORT = 8766, U = (p) => `http://localhost:${PORT}/${p}`;
const fails = []; const ok = (c, m) => { if (!c) { fails.push(m); console.log("FAIL", m); } else console.log("ok", m); };
const errors = []; const watch = (pg, tag) => pg.on("pageerror", (e) => errors.push(tag + ": " + e.message));
const tasks = (pg, kind) => pg.evaluate((k) => MXTasks.all().filter((t) => !k || t.kind === k), kind);
const last = async (pg, kind) => (await tasks(pg, kind)).pop() || {};
const waitState = (pg, kind, states, ms) => pg.waitForFunction(([k, s]) => { const t = MXTasks.all().filter((x) => x.kind === k).pop(); return t && s.includes(t.state); }, [kind, states], { timeout: ms || 90000, polling: 400 });
async function plan(pg, text, len) { await pg.click('[data-kind="kids"]', { timeout: 1500 }).catch(() => {}); if (await pg.locator("#optLen").isVisible()) await pg.fill("#optLen", String(len || 8)); await pg.fill("#prompt", text); await pg.click("#sendBtn"); await pg.waitForTimeout(500); }
async function openPanel(pg) { if (await pg.locator("#mx-panel").isHidden()) await pg.click("#mx-pill"); await pg.waitForTimeout(250); }
const APP = { args: ["--autoplay-policy=no-user-gesture-required"] };   // like the Android and desktop apps: sound can start without a tap

(async () => {
  await new Promise((r) => srv.listen(PORT, r));
  try {
    // Notification bell: task results and downloads land in the bell; unread count; opening one goes to it; settings
    { const b = await chromium.launch(APP); const pg = await (await b.newContext({ viewport: { width: 1280, height: 860 }, acceptDownloads: true })).newPage(); watch(pg, "bell");
      await pg.goto(U("deck.html")); await pg.waitForTimeout(700);
      ok(await pg.locator(".dk-top .mx-bell").isVisible(), "bell: in the top bar of the deck");
      await pg.evaluate(() => { const t = MXTasks.create({ kind: "make", title: "Moon bunny reel", page: "workspace.html", icon: "🎬" }); t.done({ msg: "moon-bunny.mp4" }); });
      await pg.evaluate(() => MXLib.saveToDevice(new Blob(["x"], { type: "video/mp4" }), "moon-bunny.mp4", { from: "workspace" }, () => {}));
      await pg.waitForTimeout(400);
      const notes = await pg.evaluate(() => MXBell.all()); ok(notes.length === 2 && notes.some((n) => n.kind === "success" && /#mxtask=\w+:open/.test(n.link)) && notes.some((n) => n.kind === "download" && n.link === "downloads.html"), "bell: a finished task and a download are both listed: " + notes.map((n) => n.kind + ":" + n.title).join(" | "));
      ok(/2 unread/.test(await pg.locator(".mx-bell").getAttribute("aria-label")) && (await pg.locator(".mx-bell .n").innerText()) === "2", "bell: shows 2 unread");
      await pg.click(".mx-bell"); ok(await pg.locator(".mx-np .it").count() === 2, "bell: the panel lists them");
      await pg.click(".mx-np [data-set]"); await pg.locator('.mx-np [data-pref="sound"]').check(); ok(await pg.evaluate(() => MXBell.prefs().sound), "bell: settings are saved");
      await pg.locator(".mx-np .it", { hasText: "Moon bunny reel" }).click(); await pg.waitForTimeout(1500);
      ok(/workspace\.html/.test(pg.url()) || await pg.locator("#mx-bg").isVisible(), "bell: opening a task notification goes to that task");
      ok(await pg.evaluate(() => MXBell.unread()) === 1, "bell: opening one marks it read");
      await pg.goto(U("downloads.html")); await pg.waitForTimeout(600); ok(await pg.locator("header .mx-bell").isVisible(), "bell: on the downloads page too");
      await b.close(); }
    // Super AI Core Task: commands to the super agent and any agent; Agent Forge makes new agents that join the network
    { const b = await chromium.launch(APP); const pg = await (await b.newContext({ viewport: { width: 1280, height: 860 }, acceptDownloads: true })).newPage(); watch(pg, "core");
      await pg.goto(U("core.html")); await pg.waitForTimeout(600);
      const say = async (t) => { await pg.fill("#cmd", t); await pg.keyboard.press("Enter"); await pg.waitForTimeout(400); };
      ok(await pg.locator("#mic").isVisible() && await pg.locator("#to option").count() >= 28, "core: voice button and every agent to send to");
      await say("Create an agent that handles sponsorship emails and brand deals");
      ok(await pg.locator("#pvName").inputValue() === "Sponsorship Manager", "core: Agent Forge names the new agent from plain words");
      await pg.click("#pvAdd"); await pg.waitForTimeout(300);
      ok(await pg.locator("#mine .ag").count() === 1 && await pg.locator('#to option:has-text("Sponsorship Manager")').count() === 1, "core: the new agent joins the team and can be commanded");
      const [dm] = await Promise.all([pg.waitForEvent("download", { timeout: 10000 }), pg.click("#mine [data-md]")]);
      const md = fs.readFileSync(await dm.path(), "utf8"); ok(/^---\nname: sponsorship-manager\ndescription: /.test(md) && /MmannXdream/.test(md), "core: exports a Claude Code agent file");
      await say("Plan this week's posts for all platforms");
      const plan = await pg.locator(".msg").last().innerText(); ok(/Publishing/.test(plan) && /MmannXdream/.test(plan), "core: the built-in planner assigns the work to the right agents");
      await say("Make a 60 s bedtime story about a sleepy moon bunny");
      await pg.locator(".msg").last().locator("button", { hasText: "Start it now" }).click(); await pg.waitForTimeout(1500);
      ok(/workspace\.html/.test(pg.url()) || await pg.locator("#mx-bg").isVisible(), "core: a video command starts in the studio");
      await pg.goto(U("command.html")); await pg.waitForTimeout(800);
      ok(await pg.evaluate(() => document.body.innerHTML.includes("Sponsorship Manager") && document.querySelector("#nAgents").textContent === "28"), "core: new agents show on the agent network");
      await pg.goto(U("core.html")); await pg.waitForTimeout(500); ok(await pg.locator(".msg").count() >= 6, "core: the conversation is kept");
      await b.close(); }
    // 1. desktop: a video keeps making while Home is open; double click; pause/resume from the dock; open when done
    { const b = await chromium.launch(APP); const pg = await (await b.newContext({ viewport: { width: 1280, height: 860 }, acceptDownloads: true })).newPage(); watch(pg, "desktop");
      await pg.goto(U("workspace.html")); await plan(pg, "A bedtime story about Bunny and Moon", 10);
      await pg.locator(".run [data-make]").first().dblclick(); await pg.waitForTimeout(800);
      const mk = await tasks(pg, "make"); ok(mk.length === 1 && mk[0].state === "running", "double click on Make starts one video, not paused or doubled: " + mk.map((t) => t.state));
      ok(/\d+%/.test(await pg.locator("#mx-pill").innerText()), "dock shows progress");
      await pg.click('a[href="index.html"]'); await pg.waitForTimeout(1200);
      ok(pg.url().endsWith("workspace.html") && await pg.locator("#mx-bg").isVisible(), "Home opens over the workspace; the workspace keeps working");
      const p0 = (await last(pg, "make")).progress; await pg.waitForTimeout(1200); const p1 = (await last(pg, "make")).progress; ok(p1 > p0, `progress keeps moving on Home (${p0.toFixed(2)} → ${p1.toFixed(2)})`);
      const t = await last(pg, "make"); ok(t.stage && (t.eta != null || t.progress > 0.8), "task has a stage and time left: " + t.stage + " · " + t.eta);
      await openPanel(pg); await pg.click('#mx-panel [data-c="pause"]'); await pg.waitForTimeout(400); const a = (await last(pg, "make")).progress; await pg.waitForTimeout(1500); const c = await last(pg, "make");
      ok(c.state === "paused" && Math.abs(c.progress - a) < 0.01, "Pause stops the video where it is");
      await pg.click('#mx-panel [data-c="resume"]'); await waitState(pg, "make", ["done"]); ok(true, "Resume finishes it");
      ok(!(await pg.locator("#viewer[open]").count()), "the finished video waits; it doesn't pop over Home");
      const pillOk = await pg.waitForFunction(() => /ready/.test(document.getElementById("mx-pill").textContent), null, { timeout: 4000, polling: 200 }).then(() => true, () => false);
      ok(pillOk, "dock says the video is ready: " + (await pg.locator("#mx-pill").innerText()).replace(/\s+/g, " "));
      await openPanel(pg); await pg.locator('#mx-panel [data-c="open"]').first().click(); await pg.waitForTimeout(700);
      ok(await pg.locator("#mx-bg").isHidden() && await pg.locator("#viewer[open]").count() === 1, "View goes back to the workspace and plays the video");
      await pg.click("#vClose");
      // cancel
      await pg.locator(".run [data-make]").first().click(); await pg.waitForTimeout(1600); await openPanel(pg); await pg.locator('#mx-panel [data-c="cancel"]').first().click();
      await waitState(pg, "make", ["cancelled"], 10000); ok(true, "Cancel from the dock stops the video");
      await openPanel(pg); ok(await pg.locator('#mx-panel [data-c="retry"]').count() >= 1, "a cancelled task offers Retry");
      await b.close(); }

    // 2. queue: two videos, the second waits its turn
    { const b = await chromium.launch(APP); const pg = await (await b.newContext({ viewport: { width: 1280, height: 860 } })).newPage(); watch(pg, "queue");
      await pg.goto(U("workspace.html")); await plan(pg, "Bunny brushes teeth", 6); await plan(pg, "Moon sings softly", 6);
      await pg.locator(".run [data-make]").first().click(); await pg.waitForTimeout(300); await pg.locator(".run [data-make]").first().click(); await pg.waitForTimeout(500);
      const q = await tasks(pg, "make"); ok(q.length === 2 && q[0].state === "running" && q[1].state === "queued", "second video is queued: " + q.map((t) => t.state));
      ok(await pg.locator("text=Queued: starts after").count() === 1, "its card says it's queued");
      await pg.waitForFunction(() => MXTasks.all().filter((t) => t.kind === "make" && t.state === "done").length === 2, null, { timeout: 90000, polling: 500 }); ok(true, "both videos finish, one after the other");
      await b.close(); }

    // 3. reload in the middle: the video starts again by itself, and finished videos are still there after another reload
    { const b = await chromium.launch(APP); const pg = await (await b.newContext({ viewport: { width: 1280, height: 860 }, acceptDownloads: true })).newPage(); watch(pg, "reload");
      await pg.goto(U("workspace.html")); await plan(pg, "A sleepy owl counts stars", 10);
      await pg.locator(".run [data-make]").first().click(); await pg.waitForTimeout(3500); await pg.reload(); await pg.waitForTimeout(2500);
      const r = await tasks(pg, "make"); ok(r.length === 1 && r[0].state === "running", "after a reload the interrupted video starts again: " + r.map((t) => t.state));
      await waitState(pg, "make", ["done"]); await pg.reload(); await pg.waitForTimeout(1500);
      ok(await pg.locator(".run [data-savemade]").count() === 1, "the finished video is kept after a reload");
      await pg.locator(".run [data-watchmade]").first().click(); await pg.waitForSelector("#viewer[open]");
      const [dl] = await Promise.all([pg.waitForEvent("download"), pg.click("#vSave")]); ok(fs.statSync(await dl.path()).size > 50000, "and it still downloads");
      await b.close(); }

    // 4. a browser that needs a tap before sound: the task asks for one tap, then continues
    { const b = await chromium.launch(); const pg = await (await b.newContext({ viewport: { width: 1280, height: 860 } })).newPage(); watch(pg, "tap");
      await pg.goto(U("workspace.html")); await plan(pg, "A tiny turtle naps", 8);
      await pg.locator(".run [data-make]").first().click(); await pg.waitForTimeout(2500); await pg.reload(); await pg.waitForTimeout(2500);
      const t = await last(pg, "make"); ok(t.state === "attention" && /tap/i.test(t.msg), "after a reload it asks for one tap: " + t.msg);
      ok(/Needs you/.test(await pg.locator("#mx-pill").innerText()), "dock shows it needs you");
      await openPanel(pg); await pg.click('#mx-panel [data-c="resume"]'); await waitState(pg, "make", ["done"]); ok(true, "Continue finishes the video");
      await b.close(); }

    // 5. AI plan: offline waits and continues by itself; a refused key fails clearly, keeps the prompt, and Retry works
    { const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1280, height: 860 } });
      await ctx.addInitScript(() => { try { if (!localStorage.getItem("mx-conn:key:gemini")) { localStorage.setItem("mx-conn:key:gemini", JSON.stringify("test-key")); localStorage.setItem("mx-ws:model", JSON.stringify("gemini")); localStorage.setItem("mx-ws:mode", JSON.stringify("fast")); } } catch (e) {} });
      let mode = "ok";
      await ctx.route(/generativelanguage\.googleapis\.com/, (r) => mode === "down" ? r.abort("internetdisconnected") : mode === "401" ? r.fulfill({ status: 401, contentType: "application/json", body: '{"error":{"message":"API key not valid"}}' })
        : r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ candidates: [{ content: { parts: [{ text: "## Mission brief\nA calm story.\n## Script\nNarrator: Once upon a time.\n## Video prompts\nmoon\n## Visuals\nstars\n## Edit plan\nslow\n## Voice\nwarm\n## QC\nok" }] } }] }) }));
      const pg = await ctx.newPage(); watch(pg, "net"); await pg.goto(U("workspace.html")); await pg.waitForTimeout(400);
      mode = "down"; await ctx.setOffline(true); await plan(pg, "Offline test story", 8); await pg.waitForTimeout(1500);
      let t = await last(pg, "plan"); ok(t.state === "waiting" && /internet/i.test(t.msg), "offline: the plan waits for the internet: " + t.msg);
      mode = "ok"; await ctx.setOffline(false); await waitState(pg, "plan", ["done", "failed"], 30000); t = await last(pg, "plan"); ok(t.state === "done", "back online: it continues by itself and finishes");
      mode = "401"; await plan(pg, "Key test story", 8); await waitState(pg, "plan", ["failed"], 30000); t = await last(pg, "plan");
      ok(/rejected the key/.test(t.error), "a refused key fails with a clear message: " + t.error);
      ok((await pg.locator(".run").first().innerText()).includes("Key test story"), "the prompt and run are kept");
      mode = "ok"; await openPanel(pg); await pg.locator('#mx-panel [data-c="retry"]').first().click(); await waitState(pg, "plan", ["done"], 30000); ok(true, "Retry finishes the plan");
      await b.close(); }

    // 6. filters page: keeps filtering while the library is open, result kept after a reload
    { const b = await chromium.launch(APP); const pg = await (await b.newContext({ viewport: { width: 1280, height: 860 } })).newPage(); watch(pg, "filters");
      await pg.goto(U("filters.html")); await pg.setInputFiles("#fileIn", FIX + "/small.mp4"); await pg.waitForSelector("#fgrid button", { timeout: 15000 });
      await pg.click('[data-f="vhs"]'); await pg.click("#apply"); await pg.waitForTimeout(600);
      await pg.click('header a[href="library.html"]'); await pg.waitForTimeout(600);
      ok(await pg.locator("#mx-bg").isVisible() && pg.url().endsWith("filters.html"), "Library opens over the filters page while it works");
      await waitState(pg, "filter", ["done", "failed"], 60000); ok((await last(pg, "filter")).state === "done", "the filter finishes in the background");
      await openPanel(pg); await pg.locator('#mx-panel [data-c="open"]').first().click(); await pg.waitForTimeout(500);
      ok(await pg.locator("#mx-bg").isHidden() && await pg.locator("#step4").isVisible(), "View shows the filtered video");
      await pg.reload(); await pg.waitForTimeout(2500); ok(await pg.locator("#step4").isVisible() && await pg.locator("#result video").count() === 1, "the file, look and result are kept after a reload");
      await b.close(); }

    // 6b. batch downloads: pick, select all, resolution, ZIP with clear names, converted sizes, cancel, retry, kept after reload
    { const cp = require("child_process"); const b = await chromium.launch(APP); const pg = await (await b.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true })).newPage(); watch(pg, "batch");
      await pg.goto(U("workspace.html")); await pg.click('[data-kind="kids"]'); await pg.fill("#optLen", "5"); await pg.fill("#optCount", "3"); await pg.selectOption("#optRes", "720p"); await pg.selectOption("#optAspect", "16:9").catch(() => {});
      await pg.fill("#prompt", "Three tiny bedtime tales"); await pg.click("#sendBtn"); const card = pg.locator(".run").first(); await card.locator("[data-make]").waitFor();
      ok(await card.locator(".vrow").count() === 3 && await card.locator("[data-dlsel]").isDisabled() && await card.locator("[data-dlallbtn]").isDisabled(), "3 video rows; download buttons off until a video is ready");
      await card.locator("[data-make]").click(); await pg.waitForTimeout(2200);
      ok((await card.locator(".vst").allInnerTexts()).join("|").includes("Waiting to be made"), "rows show which videos are still being made");
      await waitState(pg, "make", ["done"], 120000); await pg.locator("#vClose").click().catch(() => {}); await pg.waitForTimeout(1200);
      ok((await card.locator(".vst").allInnerTexts()).every((t) => t === "Ready"), "finished rows say Ready");
      ok((await card.locator(".vrow .inf small").first().innerText()).match(/5 s · MP4 · 1280×720 · [\d.]+ (MB|KB)/), "rows show duration, format, size in pixels and file size");
      ok(await card.locator(".vrow .th img").count() === 3, "rows show a thumbnail");
      await card.locator("[data-dlall-pick]").check(); await card.locator("[data-dlpick]").nth(1).uncheck();
      ok(await card.locator("[data-dlall-pick]").evaluate((e) => e.indeterminate) && /Selected: 2 of 3/.test(await card.locator(".dlbar .cnt").first().innerText()), "Select all, then one unticked: 2 of 3 selected");
      const [d1] = await Promise.all([pg.waitForEvent("download", { timeout: 60000 }), card.locator("[data-dlsel]").dblclick()]); await d1.saveAs(OUT + "/batch1.zip");
      ok(d1.suggestedFilename() === "three-tiny-bedtime-tales_2-videos_original.zip" && (await tasks(pg, "export")).length === 1, "double click makes one ZIP: " + d1.suggestedFilename());
      const l1 = cp.execSync(`unzip -Z1 ${OUT}/batch1.zip`).toString().trim().split("\n"); ok(l1.join(",") === "video_01_original.mp4,video_03_original.mp4", "ZIP holds the picked videos with clear names: " + l1);
      await card.locator("[data-dlres]").selectOption("1080p"); const dp = pg.waitForEvent("download", { timeout: 120000 }); await card.locator("[data-dlallbtn]").click(); await pg.waitForTimeout(1800);
      await pg.click('a[href="library.html"]'); await pg.waitForTimeout(1200); ok(await pg.locator("#mx-bg").isVisible() && (await last(pg, "export")).state === "running", "the download keeps preparing while Library is open");
      const d2 = await dp; await d2.saveAs(OUT + "/batch2.zip"); cp.execSync(`rm -rf ${OUT}/b2 && unzip -q ${OUT}/batch2.zip -d ${OUT}/b2`);
      const sz = fs.readdirSync(OUT + "/b2").sort().map((f) => f + "=" + cp.execSync(`ffprobe -v error -select_streams v -show_entries stream=width,height -of csv=p=0 ${OUT}/b2/${f}`).toString().trim());
      ok(sz.join(",") === "video_01_1080p.mp4=1920,1080,video_02_1080p.mp4=1920,1080,video_03_1080p.mp4=1920,1080", "1080p ZIP: every video converted to 1920×1080: " + sz);
      await pg.evaluate(() => MXTasks.hideBg()); await pg.waitForTimeout(400);
      await card.locator("[data-dlallbtn]").click(); await pg.waitForTimeout(2500); await card.locator("[data-dlcancel]").click(); await pg.waitForTimeout(800);
      ok(/cancelled/i.test(await card.locator(".dlprog").innerText()) && await card.locator("[data-dlretry]").count() === 1, "Cancel stops it and offers Retry");
      const dp3 = pg.waitForEvent("download", { timeout: 120000 }); await card.locator("[data-dlretry]").click(); ok(/1080p\.zip$/.test((await dp3).suggestedFilename()), "Retry makes the ZIP");
      await pg.waitForTimeout(500); await pg.reload(); await pg.waitForTimeout(2000);
      ok(await pg.locator(".run").first().locator("[data-dlagain]").count() === 1, "after a reload the ZIP can be downloaded again (kept 24 hours)");
      const c2 = pg.locator(".run").first(); await c2.locator("[data-dlres]").selectOption("original"); await c2.locator("[data-dlpick]").first().check();
      const [d4] = await Promise.all([pg.waitForEvent("download"), c2.locator("[data-dlsel]").click()]); ok(d4.suggestedFilename() === "video_01_original.mp4", "one video downloads as a single file: " + d4.suggestedFilename());
      await b.close(); }

    // 6c. Command Deck + Analytics: the AI command starts a run in the workspace, the deck follows tasks, ZIPs media; analytics charts and CSV
    { const cp = require("child_process"); const b = await chromium.launch(APP); const pg = await (await b.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true })).newPage(); watch(pg, "deck");
      await pg.goto(U("deck.html")); await pg.waitForTimeout(800);
      ok(await pg.locator(".dk-side a[aria-current=page]").innerText() === "Dashboard" && await pg.locator("#guardian").isVisible(), "deck: sidebar and the animated guardian hero");
      ok(await pg.locator("#goBtn").isDisabled(), "deck: Generate is off until there's an idea");
      await pg.click('[data-k="kids"]'); await pg.fill("#cmdText", "A sleepy owl counts the stars"); await pg.click("#goBtn"); await pg.waitForURL(/workspace\.html/); await pg.waitForTimeout(1500);
      ok((await pg.locator(".run").first().innerText()).includes("A sleepy owl counts the stars"), "deck: the AI command starts the run in the workspace");
      if (await pg.locator("#optLen").isVisible()) await pg.fill("#optLen", "5");
      await pg.locator(".run [data-make]").first().click(); await pg.waitForTimeout(1200); await pg.click('a[href="deck.html"]'); await pg.waitForTimeout(1800);
      ok(await pg.locator("#mx-bg").isVisible() && /Working/.test(await pg.frameLocator("#mx-bg iframe").locator("#tq").innerText()), "deck opens over the working workspace and its queue shows the running video");
      await waitState(pg, "make", ["done"], 240000); await pg.goto(U("workspace.html")); await pg.waitForTimeout(800);
      await pg.locator(".run [data-make]").first().click(); await pg.waitForTimeout(1500); await waitState(pg, "make", ["done"], 240000); await pg.goto(U("deck.html")); await pg.waitForTimeout(2500);
      ok(await pg.locator(".mi").count() >= 1 && /VIDEOS MADE\s*\d/.test(await pg.locator("#kpis").innerText()), "deck: media library and numbers come from this device");
      await pg.locator("#mAll").check(); const [dz] = await Promise.all([pg.waitForEvent("download", { timeout: 30000 }), pg.click("#mZip")]);
      const zf = OUT + "/deck.zip"; await dz.saveAs(zf); const nz = cp.execSync(`unzip -Z1 ${zf} 2>/dev/null || true`).toString().trim();
      ok(/\.zip$/.test(dz.suggestedFilename()) ? nz.split("\n").length >= 1 && !/error/i.test(cp.execSync(`unzip -t ${zf}`).toString()) : /\.(mp4|webm)$/.test(dz.suggestedFilename()), "deck: batch download gives a valid file: " + dz.suggestedFilename());
      await pg.goto(U("analytics.html")); await pg.waitForTimeout(3500);
      ok(await pg.locator("#perf svg rect[data-i]").count() === 14 && await pg.locator("#legend span").count() === 6, "analytics: 14-day stacked chart with a legend");
      ok(/Tasks finished\s*[1-9]/i.test(await pg.locator("#kpis").innerText()) && await pg.locator("#tbl tbody tr").count() >= 1, "analytics: KPIs and the task table use the real task history");
      await pg.hover("#perf rect[data-i='13']"); await pg.waitForTimeout(150); ok(await pg.locator(".tip").isVisible(), "analytics: hovering a day shows the breakdown");
      ok(await pg.locator("#radar circle[data-i]").count() === 6 && await pg.locator("#rings svg").count() === 3, "analytics: capability radar and utilization rings");
      ok(await pg.locator("#fps svg path").count() >= 1, "analytics: live frame-rate chart draws");
      await pg.click('#range [data-d="7"]'); ok(await pg.locator("#perf svg rect[data-i]").count() === 7, "analytics: date range switches to 7 days");
      const [dc] = await Promise.all([pg.waitForEvent("download"), pg.click("#csv")]); const csv = fs.readFileSync(await dc.path(), "utf8"); ok(csv.startsWith("task,type,status,seconds,finished") && csv.split("\n").length >= 2, "analytics: CSV export");
      await b.close(); }

    // 6d. MmannXdream Command: agent network, details panel, assign, tabs; cards on phones
    { const b = await chromium.launch(); const pg = await (await b.newContext({ viewport: { width: 1440, height: 1000 } })).newPage(); watch(pg, "command");
      await pg.goto(U("command.html")); await pg.waitForTimeout(1000);
      ok(/MmannXdream\s*Command/.test(await pg.locator(".hd h1").innerText()) && await pg.locator("#net .nd").count() === 28, "command: brand header and the network of the Super Agent + 27 agents");
      await pg.focus('#net .nd[data-id="clipping-specialist"]'); await pg.keyboard.press("Enter"); await pg.waitForTimeout(450);
      ok(await pg.locator("#det.on").isVisible() && /Clipping/.test(await pg.locator("#detName").innerText()), "command: keyboard opens an agent's details panel");
      await pg.keyboard.press("Escape"); await pg.waitForTimeout(400); ok(!(await pg.locator("#det.on").count()), "command: Escape closes it");
      await pg.click('#tabs [data-v="tech"]'); ok(await pg.locator("#net .nd.hi").count() === 21, "command: Tech team tab highlights the 20 tech agents + core");
      await pg.fill("#q", "subtitle"); ok(await pg.locator("#net .nd.hi").count() === 2, "command: search finds an agent");
      await pg.fill("#q", ""); await pg.click('#tabs [data-v="all"]'); await pg.click('[data-assign="core"]'); await pg.fill("#asText", "A tiny dragon learns to fly");
      await pg.click("#asGo"); await pg.waitForURL(/workspace\.html/, { timeout: 8000 }); await pg.waitForTimeout(1200);
      ok((await pg.locator(".run").first().innerText()).includes("A tiny dragon learns to fly"), "command: Assign a task starts it in the workspace");
      const ph = await (await b.newContext({ ...devices["Pixel 7"], deviceScaleFactor: 1 })).newPage(); watch(ph, "command-phone"); await ph.goto(U("command.html")); await ph.waitForTimeout(900);
      ok(await ph.locator(".acard").count() === 27 && await ph.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "command on a phone: the network becomes a card grid that fits");
      await b.close(); }

    // 7. phone and tablet: dock, task list and the page layer fit; the Back button closes the layer
    for (const [name, dev] of [["phone", devices["Pixel 7"]], ["tablet", devices["iPad Pro 11"]]]) {
      const b = await chromium.launch(APP); const pg = await (await b.newContext({ ...dev, deviceScaleFactor: 1 })).newPage(); watch(pg, name);
      await pg.goto(U("workspace.html")); await plan(pg, "A firefly lights the way", 8);
      await pg.locator(".run [data-make]").first().scrollIntoViewIfNeeded(); await pg.locator(".run [data-make]").first().click(); await pg.waitForTimeout(1200);
      const pb = await pg.locator("#mx-pill").boundingBox(); const cb = await pg.locator("#composer").boundingBox();
      ok(pb && cb && (pb.y + pb.height <= cb.y + 2 || cb.y + cb.height < pb.y), `${name}: the dock sits clear of the composer`);
      await pg.evaluate(() => document.querySelector('a[href="index.html"]').click()); await pg.waitForTimeout(1200);
      ok(await pg.locator("#mx-bg").isVisible(), `${name}: Home opens over the workspace`);
      await openPanel(pg); const bb = await pg.locator("#mx-panel").boundingBox(); const vw = pg.viewportSize().width;
      ok(bb && bb.x >= 0 && bb.x + bb.width <= vw && await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name}: task list fits the screen`);

      await pg.screenshot({ path: `${OUT}/tasks-${name}.png` });
      await waitState(pg, "make", ["done"]); ok(true, `${name}: the video finishes`);
      await pg.goBack(); await pg.waitForTimeout(600); ok(await pg.locator("#mx-bg").isHidden() && pg.url().endsWith("workspace.html"), `${name}: Back closes the layer and stays in the app`);
      const db = await pg.locator(".run .dlbar").first().boundingBox(); ok(db && db.x >= 0 && db.x + db.width <= vw + 1, `${name}: the download bar fits the screen`);
      await pg.locator(".run .dlbar").first().scrollIntoViewIfNeeded(); await pg.screenshot({ path: `${OUT}/downloads-${name}.png` });
      await b.close(); }
  } catch (e) { fails.push("crashed: " + e.message); console.log("CRASH", e.message); }
  ok(errors.length === 0, "no page errors: " + errors.join(" | "));
  srv.close(); console.log(fails.length ? `\n${fails.length} FAILED` : "\nALL PASSED"); process.exit(fails.length ? 1 : 0);
})();
