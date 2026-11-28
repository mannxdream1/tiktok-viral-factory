// Workspace UI test with a stubbed Gemini and a simulated Android bridge: node tests/workspace.test.cjs (needs playwright + chromium).
const { chromium } = require("playwright");
const http = require("http"), fs = require("fs"), path = require("path");
const ROOT = path.resolve(__dirname, "../web");   // run python3 build_web.py first
const OUT = require("os").tmpdir();              // screenshots go here
const srv = http.createServer((q, r) => { let p = path.join(ROOT, decodeURIComponent(q.url.split("?")[0])); if (p.endsWith("/")) p += "index.html";
  fs.readFile(p, (e, d) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { "Content-Type": p.endsWith(".js") ? "text/javascript" : p.endsWith(".html") ? "text/html" : "application/octet-stream" }); r.end(d); }); });
const fails = []; const ok = (c, m) => { if (!c) { fails.push(m); console.log("FAIL", m); } else console.log("ok", m); };
const QC = 'Score 9/10.\n```json\n{"product":{"product_name":"Moon Bunny","category":"kids"},"seo":{"caption":"c","hashtags":["#kids"]},"variations":[{"variation_id":"A","title":"t","hook_formula":"curiosity_gap","segments":[{"start_sec":0,"end_sec":3,"segment_role":"hook","narration":"Hi","visual_type":"ai_generated","on_screen_text":"Hi","sfx_type":"none"}]}]}\n```';
(async () => {
  await new Promise((ok) => srv.listen(8765, ok));
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1280, height: 860 }, deviceScaleFactor: 1 });
  const errors = []; let calls = []; let fail429 = 0;
  await ctx.route("https://generativelanguage.googleapis.com/**", async (route) => {
    const body = route.request().postDataJSON(); calls.push(body);
    if (fail429 > 0) { fail429--; return route.fulfill({ status: 429, contentType: "application/json", body: '{"error":{"message":"quota"}}' }); }
    const task = JSON.stringify(body); const qc = task.includes("Final review & QC)");
    const txt = qc ? QC : "## Result\n- point one\n- **bold** two\n\n| t | narration |\n|---|---|\n| 0-3 | Hello |";
    await new Promise((r) => setTimeout(r, 60));
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ candidates: [{ content: { parts: [{ text: txt }] } }] }) });
  });
  await ctx.route("https://chatgpt.com/**", (r) => r.fulfill({ status: 200, contentType: "text/html", body: "ok" }));
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(e.message)); page.on("console", (m) => m.type() === "error" && !m.text().includes("429") && errors.push(m.text()));
  await page.goto("http://localhost:8765/index.html");
  await page.waitForTimeout(400);
  await page.screenshot({ path: OUT + "/1-empty.png" });
  ok(await page.locator("#prompt").getAttribute("placeholder") === "Describe your video idea, upload references, or tell your AI assistant what to create...", "placeholder");
  ok(await page.locator("#sendBtn").isDisabled(), "send disabled when empty");
  // model menu
  await page.click("#modelBtn"); await page.waitForTimeout(100);
  await page.screenshot({ path: OUT + "/2-models.png" });
  const txt = await page.locator("#modelPop").innerText();
  ok(/Claude API[\s\S]*Paid/.test(txt) && /OpenAI API[\s\S]*Paid/.test(txt), "paid models labelled paid");
  ok(!/Claude API[^\n]*\n?[^\n]*Free/.test(txt), "claude API not labelled free");
  await page.keyboard.press("Escape");
  // typing, shift+enter
  await page.fill("#prompt", "A calm bedtime story");
  await page.focus("#prompt"); await page.keyboard.press("Shift+Enter"); await page.keyboard.type("about a moon bunny");
  ok((await page.inputValue("#prompt")).includes("\n"), "shift+enter newline");
  // attachments
  await page.setInputFiles("#fileIn", [{ name: "ref.png", mimeType: "image/png", buffer: fs.readFileSync(ROOT + "/icons/icon-192.png") }, { name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("bunny is blue") }]);
  await page.waitForTimeout(300);
  ok(await page.locator(".file").count() === 2, "2 previews");
  ok(await page.locator(".file img").count() === 1, "image thumb");
  // select gemini without key -> warning, prompt kept
  await page.click("#modelBtn"); await page.click('.opt[data-id="gemini"]');
  ok((await page.inputValue("#prompt")).includes("moon bunny") && await page.locator(".file").count() === 2, "switch keeps prompt+files");
  // set key and run
  await page.evaluate(() => localStorage.setItem("mx-conn:key:gemini", JSON.stringify("k")));
  await page.evaluate(() => dispatchEvent(new Event("pageshow")));
  await page.screenshot({ path: OUT + "/3-composer-files.png" });
  fail429 = 1;
  await page.focus("#prompt"); await page.keyboard.press("End"); await page.keyboard.press("Enter");
  await page.waitForSelector(".step.error", { timeout: 5000 });
  ok(/free limit/.test(await page.locator(".errbox").innerText()), "429 friendly error");
  await page.screenshot({ path: OUT + "/4-error.png" });
  await page.click("[data-retry]");
  await page.waitForSelector("[data-md]", { timeout: 10000 });
  ok(await page.locator(".step.done").count() === 7, "7 steps done");
  ok(!(await page.locator("[data-json]").isDisabled()), "json export enabled");
  const first = calls.find((c) => c.contents[0].parts.some((p) => p.inline_data));
  ok(first && first.contents[0].parts.filter((p) => p.inline_data).length === 2, "brief got 2 files inline");
  ok(calls.filter((c) => c.contents[0].parts.some((p) => p.inline_data)).length <= 2, "files only sent to brief step");
  ok(/Moon Bunny|moon bunny/i.test(JSON.stringify(calls.at(-1))), "context passed");
  const [dl] = await Promise.all([page.waitForEvent("download"), page.click("[data-json]")]);
  const j = JSON.parse(fs.readFileSync(await dl.path(), "utf8")); ok(j.variations.length === 1, "tvf json download");
  await page.screenshot({ path: OUT + "/5-run.png", fullPage: true });
  // handoff
  await page.click("#modelBtn"); await page.click('.opt[data-id="chatgpt"]');
  await page.fill("#prompt", "Product ad for a bottle");
  const [pop] = await Promise.all([ctx.waitForEvent("page"), page.click("#sendBtn")]);
  await pop.waitForLoadState(); ok(pop.url().startsWith("https://chatgpt.com/?q="), "handoff opens chatgpt");
  await pop.close();
  const ans = "## MISSION BRIEF\nbrief\n## STORY & SCRIPT\nscript\n## VIDEO PROMPT ENGINEER\np\n## IMAGE & VISUALS\nv\n## SCENE & EDIT PLAN\ne\n## VOICEOVER & AUDIO\na\n## FINAL REVIEW & QC\n" + QC;
  await page.locator(".handoff textarea").fill(ans); await page.click("[data-paste]");
  await page.waitForTimeout(200);
  ok(await page.locator(".run").first().locator(".step.done").count() === 7, "handoff paste parsed into 7 steps");
  // settings name
  await page.click("#settingsBtn"); await page.fill("#setName", "Shadow Monarch"); await page.click('button[value="ok"]'); await page.waitForTimeout(150);
  ok((await page.locator("#supremeName").innerText()) === "Shadow Monarch", "supreme name setting");
  // history
  await page.click("#histBtn"); ok(await page.locator("#histPop .use").count() >= 2, "history recorded"); await page.keyboard.press("Escape");
  // reload persistence
  await page.reload(); await page.waitForTimeout(300);
  ok(await page.locator(".run").count() === 2, "runs persisted");
  // mobile
  const m = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  const mp = await m.newPage(); mp.on("pageerror", (e) => errors.push(e.message));
  await mp.goto("http://localhost:8765/index.html"); await mp.waitForTimeout(300);
  await mp.screenshot({ path: OUT + "/6-mobile.png" });
  ok(await mp.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "no horizontal scroll mobile");
  await mp.click("#modelBtn"); await mp.waitForTimeout(100); await mp.screenshot({ path: OUT + "/7-mobile-models.png" });
  const bb = await mp.locator("#modelPop").boundingBox(); ok(bb.x >= 0 && bb.x + bb.width <= 390, "model popover fits mobile");
  // Android bridge (simulated)
  const an = await b.newContext({ viewport: { width: 390, height: 844 } });
  await an.addInitScript(() => {
    window.__calls = [];
    window.MXNative = {
      speechAvailable: () => true,
      startSpeech: (l) => { __calls.push(["start", l]); const n = __calls.filter((c) => c[0] === "start").length;
        setTimeout(() => window.__mxNative("start", ""), 10);
        if (n === 1) { setTimeout(() => window.__mxNative("partial", "a sleepy"), 30); setTimeout(() => { window.__mxNative("final", "a sleepy bunny"); window.__mxNative("end", ""); }, 60); }
        if (n === 2) setTimeout(() => window.__mxNative("partial", "under the moon"), 30); },
      stopSpeech: () => { __calls.push(["stop"]); setTimeout(() => { window.__mxNative("final", "under the moon"); window.__mxNative("end", ""); }, 20); },
      saveFile: (n, m, t) => { __calls.push(["save", n, m, t.length]); return "Downloads/MmannXdream/" + n; },
      copy: (t) => { __calls.push(["copy", t.length]); return true; },
      share: (ti, t) => __calls.push(["share", ti]),
    };
  });
  await an.route("https://generativelanguage.googleapis.com/**", (route) => { const qc = JSON.stringify(route.request().postDataJSON()).includes("Final review & QC)");
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ candidates: [{ content: { parts: [{ text: "## MISSION BRIEF\nb\n## STORY & SCRIPT\ns\n## VIDEO PROMPT ENGINEER\np\n## IMAGE & VISUALS\nv\n## SCENE & EDIT PLAN\ne\n## VOICEOVER & AUDIO\na\n## FINAL REVIEW & QC\n" + QC }] } }] }) }); });
  const ap = await an.newPage(); ap.on("pageerror", (e) => errors.push(e.message));
  await ap.goto("http://localhost:8765/index.html");
  await ap.click("#micBtn"); await ap.waitForTimeout(200);
  ok(!(await ap.locator("#live").isHidden()), "native: recording indicator");
  ok((await ap.inputValue("#prompt")).startsWith("a sleepy bunny"), "native: final text kept, restarted");
  await ap.click("#liveStop"); await ap.waitForTimeout(200);
  ok((await ap.inputValue("#prompt")).trim() === "a sleepy bunny under the moon", "native: transcript complete");
  ok(await ap.locator("#live").isHidden(), "native: stopped");
  await ap.evaluate(() => { localStorage.setItem("mx-conn:key:gemini", JSON.stringify("k")); localStorage.setItem("mx-ws:model", JSON.stringify("gemini")); localStorage.setItem("mx-ws:mode", JSON.stringify("fast")); });
  await ap.reload(); await ap.fill("#prompt", "bunny"); await ap.click("#sendBtn");
  await ap.waitForSelector("[data-md]", { timeout: 5000 }).catch(() => {});
  const st = await ap.evaluate(() => [...document.querySelectorAll(".step .st")].map((e) => e.textContent).join("|"));
  if (await ap.locator("[data-md]").count()) {
    await ap.click("[data-md]"); ok(/Saved to Downloads/.test(await ap.locator(".toast").innerText()), "native: saved toast"); await ap.click("[data-share]"); await ap.click("[data-copyall]"); await ap.waitForTimeout(100);
    const calls = await ap.evaluate(() => __calls.map((c) => c[0]));
    ok(calls.includes("save") && calls.includes("share") && calls.includes("copy"), "native: save, share, copy");
  } else ok(false, "native: fast run finished (" + st + ")");
  // shadow page still works
  await mp.goto("http://localhost:8765/shadow.html"); await mp.waitForTimeout(500);
  ok(errors.length === 0, "no page errors: " + errors.join(" | "));
  await b.close(); srv.close();
  console.log(fails.length ? `\n${fails.length} FAILED` : "\nALL PASSED");
})();
