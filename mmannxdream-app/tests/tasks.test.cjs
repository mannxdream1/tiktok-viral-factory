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
      ok(/ready/.test(await pg.locator("#mx-pill").innerText()), "dock says the video is ready");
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
      await b.close(); }
  } catch (e) { fails.push("crashed: " + e.message); console.log("CRASH", e.message); }
  ok(errors.length === 0, "no page errors: " + errors.join(" | "));
  srv.close(); console.log(fails.length ? `\n${fails.length} FAILED` : "\nALL PASSED"); process.exit(fails.length ? 1 : 0);
})();
