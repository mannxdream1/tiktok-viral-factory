// MXTasks: background tasks for every MmannXdream page.
// A task (planning, making a video, cutting clips, filtering, upscaling) runs in the page that started it. While any task
// runs, other pages open in a layer over that page, so the work never stops. Tasks are listed in a dock (bottom right)
// with progress, stage and time left, and can be paused, resumed, cancelled or retried. The task list is saved on the
// device; after a reload or crash the owning page picks interrupted tasks up again. Inputs and finished files are kept
// in IndexedDB (MXTasks.store) so they survive a reload.
(function () {
  "use strict";
  if (window.MXTasks) return;
  const KEY = "mx-tasks", HB = 1500, STALE = 6000, KEEP = 40;
  const ACTIVE = new Set(["queued", "running", "paused", "waiting", "attention"]);
  const INST = Math.random().toString(36).slice(2, 10);
  const here = () => location.pathname.split("/").pop() || "index.html";
  const shell = !!(window.MXDesktop || window.MXNative);
  // the top-most MmannXdream window (pages opened over a running task live in iframes inside it)
  const mxParent = (() => { try { return window.parent !== window && window.parent.MXTasks ? window.parent : null; } catch (e) { return null; } })();
  const isTop = !mxParent;
  const TOPW = (() => { let w = window; try { while (w.parent !== w && w.parent.MXTasks) w = w.parent; } catch (e) {} return w; })();

  // ---------- task list (localStorage, shared by every page and tab) ----------
  const read = () => { try { const v = JSON.parse(localStorage.getItem(KEY) || "[]"); return Array.isArray(v) ? v : []; } catch (e) { return []; } };
  const write = (list) => { try { localStorage.setItem(KEY, JSON.stringify(list.slice(-KEEP))); } catch (e) {} };
  let bc = null; try { bc = new BroadcastChannel("mx-tasks"); } catch (e) {}
  const subs = new Set(); const emit = () => subs.forEach((f) => { try { f(); } catch (e) {} });
  const changed = () => { try { bc && bc.postMessage({ t: "changed" }); } catch (e) {} emit(); };
  addEventListener("storage", (e) => { if (e.key === KEY) emit(); });
  function patch(id, fn) { const list = read(); const t = list.find((x) => x.id === id); if (!t) return null; fn(t); t.updated = Date.now(); write(list); changed(); return t; }
  const all = () => read();
  const get = (id) => read().find((x) => x.id === id) || null;
  const stale = (t) => ACTIVE.has(t.state) && !live.has(t.id) && Date.now() - (t.hb || 0) > STALE;
  const view = (t) => (stale(t) ? { ...t, state: "interrupted" } : t);   // what the dock shows
  function remove(id) { write(read().filter((x) => x.id !== id)); changed(); }

  // ---------- tasks owned by this page ----------
  const live = new Map();   // id -> Task
  const lanes = {};         // lane name -> promise chain (one task at a time per lane, e.g. "render")
  const abortErr = () => { const e = new Error("Cancelled."); e.cancelled = true; return e; };
  class Task {
    constructor(rec) { this.id = rec.id; this.kind = rec.kind; this.lane = rec.lane; this.canPause = rec.canPause; this.ctl = new AbortController(); this.paused = false;
      this._pf = new Set(); this._gw = []; this._tick = 0; this._w = 0; this._rec = rec; this._ended = false; }
    get signal() { return this.ctl.signal; }
    get state() { return this._rec.state; }
    _set(f, now) { Object.assign(this._rec, f); this._rec.hb = Date.now();
      if (now || Date.now() - this._w > 300) { this._w = Date.now(); const r = this._rec; patch(this.id, (t) => Object.assign(t, r)); }
      else if (!this._pend) { this._pend = setTimeout(() => { this._pend = null; this._w = Date.now(); const r = this._rec; patch(this.id, (t) => Object.assign(t, r)); }, 320); } }
    _acc() { if (this._rec.state === "running" && this._tick) this._rec.activeMs += Date.now() - this._tick; this._tick = Date.now(); }
    // wait for this task's turn in its lane (it shows as "Queued" until then)
    turn() {
      if (!this.lane) { this._go(); return Promise.resolve(); }
      const prev = lanes[this.lane] || Promise.resolve(); const mine = new Promise((r) => { this._release = r; });
      lanes[this.lane] = prev.then(() => mine);
      return prev.then(() => { if (this.signal.aborted) throw abortErr(); this._go(); });
    }
    _go() { this._tick = Date.now(); this._set({ state: "running", started: this._rec.started || Date.now(), msg: "" }, true); }
    update(o) {
      if (this._ended) return; this._acc(); const f = {};
      if (o.progress != null) f.progress = Math.max(0, Math.min(1, +o.progress || 0));
      if (o.stage != null) f.stage = String(o.stage); if (o.msg != null) f.msg = String(o.msg);
      const p = f.progress != null ? f.progress : this._rec.progress; const a = this._rec.activeMs;
      f.eta = p > 0.02 && a > 1500 ? Math.round((a * (1 - p)) / p / 1000) : null;
      if (o.total) f.total = o.total; this._set(f);
    }
    running(msg) { if (this._ended) return; this._acc(); this._set({ state: this.paused ? "paused" : "running", msg: msg || "" }, true); }
    waiting(msg) { if (this._ended) return; this._acc(); this._set({ state: "waiting", msg: msg || "Waiting…" }, true); }
    attention(msg, action, onContinue) { if (this._ended) return; this._acc(); this._onAttn = onContinue || null; this._set({ state: "attention", msg: msg || "Needs you", action: action || "" }, true); notify("Needs your attention", this._rec.title + ": " + (msg || ""), this.id); }
    // wait for the owner to tap the task's button (e.g. a browser that needs a tap before sound can start)
    ask(msg, action) { return new Promise((ok, no) => { if (this.signal.aborted) return no(abortErr());
      this.attention(msg, action, () => { this._onAttn = null; this.running(); ok(); }); this.signal.addEventListener("abort", () => no(abortErr()), { once: true }); }); }
    pause() { if (!this.canPause || this.paused || this._ended || this._rec.state !== "running") return false; this._acc(); this.paused = true; this._set({ state: "paused", msg: "Paused" }, true); this._pf.forEach((f) => f(true)); return true; }
    resume() { if (!this.paused || this._ended) return false; this.paused = false; this._tick = Date.now(); this._set({ state: "running", msg: "" }, true); this._pf.forEach((f) => f(false)); this._gw.splice(0).forEach((r) => r()); return true; }
    cancel() { if (this._ended) return; if (this.paused) { this.paused = false; this._pf.forEach((f) => f(false)); } this.ctl.abort(); this._gw.splice(0).forEach((r) => r()); this._set({ msg: "Cancelling…" }, true); }
    onPause(fn) { this._pf.add(fn); return () => this._pf.delete(fn); }
    // for step-by-step work: resolves when not paused; throws when cancelled
    async gate() { while (this.paused && !this.signal.aborted) await new Promise((r) => this._gw.push(r)); if (this.signal.aborted) throw abortErr(); }
    _end(f, note) { if (this._ended) return; this._acc(); this._ended = true; logEnd(this._rec, f.state); clearTimeout(this._pend); live.delete(this.id); this._set({ ...f, eta: null, ended: Date.now(), seen: isTop && !bgVisible() && !document.hidden /* finished in front of you counts as seen */ }, true); if (this._release) this._release(); if (note) note(); }
    done(o) { o = o || {}; this._end({ state: "done", progress: 1, msg: o.msg || "", stage: "Finished" }, () => notify((this._rec.icon || "✅") + " " + this._rec.title + " is ready", o.msg || "", this.id)); }
    fail(err) { const m = (err && err.message) || String(err || "Something went wrong."); this._end({ state: "failed", error: m, msg: "" }, () => notify("⚠️ " + this._rec.title + " failed", m, this.id)); }
    cancelled() { this._end({ state: "cancelled", msg: "" }); }
    // finish according to an error: cancelled or failed
    settle(err) { if (this.signal.aborted || (err && err.cancelled)) this.cancelled(); else this.fail(err); }
  }
  // a long, small history of finished tasks for the analytics page (kind, result, time spent, when)
  function logEnd(r, state) { try { const L = JSON.parse(localStorage.getItem("mx-task-log") || "[]"); L.push({ id: r.id, k: r.kind, s: state, ms: Math.round(r.activeMs || 0), t: Date.now(), n: String(r.title || "").slice(0, 80) });
    localStorage.setItem("mx-task-log", JSON.stringify(L.slice(-600))); } catch (e) {} }
  const log = () => { try { return JSON.parse(localStorage.getItem("mx-task-log") || "[]"); } catch (e) { return []; } };
  function create(spec) {
    const now = Date.now(); const id = "t" + now.toString(36) + Math.random().toString(36).slice(2, 6);
    const rec = { id, kind: spec.kind, title: spec.title || "Task", icon: spec.icon || "⚙️", page: spec.page || here(), ref: spec.ref || "", lane: spec.lane || "",
      canPause: !!spec.canPause, state: spec.lane ? "queued" : "running", progress: 0, stage: spec.stage || "", msg: spec.lane ? "Waiting for the task before it" : "", error: "",
      created: now, started: 0, activeMs: 0, eta: null, owner: INST, hb: now, seen: true, data: spec.data || null };
    let list = read(); if (spec.replaces) list = list.filter((x) => x.id !== spec.replaces);
    list.push(rec); write(list);
    const t = new Task(rec); live.set(id, t); changed(); askNotify(); return t;
  }
  // is there already a live task for this thing? (stops double clicks starting the same work twice)
  const busyWith = (kind, ref) => [...live.values()].some((t) => t.kind === kind && t._rec.ref === ref && !t._ended);
  setInterval(() => { if (!live.size) return; const ids = new Set(live.keys()); const now = Date.now(); const list = read(); let n = 0;
    for (const t of list) if (ids.has(t.id)) { t.hb = now; n++; } if (n) { write(list); try { bc && bc.postMessage({ t: "hb" }); } catch (e) {} } }, HB);

  // ---------- commands from the dock (any window) ----------
  const handlers = {};   // kind -> { retry(task), resume(task), open(task) } registered by the page that runs that kind
  function register(kind, h) { handlers[kind] = h; }
  function applyCmd(id, cmd) { const t = live.get(id); if (!t) return false;
    if (cmd === "pause") t.pause(); else if (cmd === "resume") { if (t._rec.state === "attention" && t._onAttn) t._onAttn(); else t.resume(); } else if (cmd === "cancel") t.cancel(); else return false; return true; }
  function control(id, cmd) {
    if (live.has(id) && applyCmd(id, cmd)) return;
    const t = get(id); if (!t) return;
    if (cmd === "dismiss") return remove(id);
    if (cmd === "open") return openTask(t);
    if (ACTIVE.has(t.state) && !stale(t) && (cmd === "pause" || cmd === "resume" || cmd === "cancel")) { try { bc && bc.postMessage({ t: "cmd", id, cmd }); } catch (e) {} relayFrames({ t: "cmd", id, cmd }); return; }
    if (cmd === "cancel") { patch(id, (x) => { x.state = "cancelled"; x.msg = ""; x.eta = null; }); return; }
    if (cmd === "retry" || cmd === "resume") return dispatch(t, cmd);
  }
  // retry / resume: the page that owns this kind of task does it; open that page if it isn't open
  function dispatch(t, cmd) {
    if (here() === t.page && handlers[t.kind]) { runHandler(t, cmd); return; }
    let claimed = false; const onClaim = (e) => { if (e.data && e.data.t === "claimed" && e.data.id === t.id) claimed = true; };
    try { bc && bc.addEventListener("message", onClaim); bc && bc.postMessage({ t: "do", id: t.id, cmd }); } catch (e) {}
    relayFrames({ t: "do", id: t.id, cmd });
    setTimeout(() => { try { bc && bc.removeEventListener("message", onClaim); } catch (e) {} if (!claimed && !frameClaimed.has(t.id)) go(t.page + "#mxtask=" + t.id + ":" + cmd); frameClaimed.delete(t.id); }, 450);
  }
  const frameClaimed = new Set();
  function runHandler(t, cmd) { const h = handlers[t.kind]; const f = h && (cmd === "resume" && h.resume ? h.resume : h.retry); if (f) { try { f(t); } catch (e) { toast("Couldn't restart: " + e.message); } } }
  function onMsg(m) {
    if (!m) return;
    if (m.t === "changed" || m.t === "hb") emit();
    else if (m.t === "cmd") applyCmd(m.id, m.cmd);
    else if (m.t === "do") { const t = get(m.id); if (t && here() === t.page && handlers[t.kind]) { try { bc && bc.postMessage({ t: "claimed", id: m.id }); } catch (e) {} try { TOPW.postMessage({ mxt: "claimed", id: m.id }, "*"); } catch (e) {} runHandler(t, m.cmd); } }
  }
  if (bc) bc.onmessage = (e) => onMsg(e.data);
  // BroadcastChannel never echoes to its own window, so the top window passes commands down to its frames too
  function relayFrames(m) { if (!isTop) return; for (const f of frames) { try { f.el.contentWindow.postMessage({ mxt: "relay", m }, "*"); } catch (e) {} } }
  addEventListener("message", (e) => { const d = e.data; if (!d || typeof d !== "object") return;
    if (d.mxt === "relay" && e.source === window.parent) onMsg(d.m);
    else if (d.mxt === "claimed") frameClaimed.add(d.id);
    else if (isTop && d.mxt === "inst") { const f = frames.find((x) => x.el.contentWindow === e.source); if (f) { f.inst = d.inst; f.path = d.path; } }
    else if (isTop && d.mxt === "nav") navFrom(d.url);
    else if (isTop && d.mxt === "toast") toast(d.text);
    else if (isTop && d.mxt === "notify") notify(d.title, d.body, d.tag, true);
    else if (d.mxt === "open" && e.source === window.parent) { try { dispatchEvent(new CustomEvent("mx-task-open", { detail: d.task })); } catch (err) {} } });

  // after a reload: this page's tasks that stopped mid-way. The page decides how to pick each one up.
  function interrupted(kinds) {
    const ks = kinds ? new Set(kinds) : null; const out = [];
    for (const t of read()) if (t.page === here() && stale(t) && (!ks || ks.has(t.kind))) out.push(t);
    for (const t of out) patch(t.id, (x) => { x.state = "interrupted"; x.msg = "Stopped when the page closed"; x.eta = null; });
    return out;
  }
  // pick up this page's stopped tasks now, and again once a crashed page's heartbeat has gone quiet
  function watchInterrupted(kinds, fn) { const run = () => { for (const t of interrupted(kinds)) { try { fn(t); } catch (e) {} } }; run(); setTimeout(run, STALE + 600); }
  // leaving or reloading: mark this page's tasks as stopped straight away, so the next page load picks them up at once
  addEventListener("pagehide", () => { if (!live.size) return; const ids = new Set(live.keys()); const list = read(); for (const t of list) if (ids.has(t.id) && ACTIVE.has(t.state)) t.hb = 0; write(list); });
  addEventListener("pageshow", (e) => { if (e.persisted && live.size) { const ids = new Set(live.keys()); const list = read(); for (const t of list) if (ids.has(t.id)) t.hb = Date.now(); write(list); } });
  // a #mxtask=<id>:<cmd> link from the dock on another page
  function pendingFromHash() { const m = /mxtask=([\w]+):(\w+)/.exec(location.hash); if (!m) return null; try { history.replaceState(history.state, "", location.pathname + location.search); } catch (e) {} const t = get(m[1]); return t ? { task: t, cmd: m[2] } : null; }

  // ---------- storage for inputs and finished files (IndexedDB) ----------
  let dbp = null;
  const db = () => dbp || (dbp = new Promise((ok, no) => { try { const r = indexedDB.open("mx-store", 1); r.onupgradeneeded = () => r.result.createObjectStore("kv"); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); } catch (e) { no(e); } }));
  async function op(mode, fn) { const d = await db(); return new Promise((ok, no) => { const tx = d.transaction("kv", mode); const req = fn(tx.objectStore("kv")); tx.oncomplete = () => ok(req && req.result); tx.onerror = tx.onabort = () => no(tx.error || new Error("Storage failed")); }); }
  const store = {
    put: (k, v) => op("readwrite", (s) => s.put(v, k)),
    get: (k) => op("readonly", (s) => s.get(k)).catch(() => undefined),
    del: (k) => op("readwrite", (s) => s.delete(k)).catch(() => {}),
    keys: async (prefix) => { try { return (await op("readonly", (s) => s.getAllKeys())).map(String).filter((k) => k.startsWith(prefix || "")); } catch (e) { return []; } },
    delPrefix: async (prefix) => { for (const k of await store.keys(prefix)) await store.del(k); },
  };

  // ---------- helpers for renderers ----------
  // pause/resume a real-time recording: recorder, audio clock and source videos
  function bindPause(task, parts) {
    if (!task || !task.onPause) return () => {};
    return task.onPause(async (p) => { const vids = (parts.vids && parts.vids()) || [];
      try { if (p) { vids.forEach((v) => v.pause()); if (parts.rec && parts.rec.state === "recording") parts.rec.pause(); if (parts.ac && parts.ac.state === "running") await parts.ac.suspend(); }
        else { if (parts.ac && parts.ac.state === "suspended") await parts.ac.resume(); if (parts.rec && parts.rec.state === "paused") parts.rec.resume(); for (const v of vids) await v.play().catch(() => {}); } } catch (e) {} });
  }
  // a frame loop that keeps going when the page is covered, hidden or minimised (animation frames stop then; a worker clock takes over)
  function frameLoop(fn) {
    let stop = false, last = 0; const run = () => { if (stop) return; last = performance.now(); try { fn(); } catch (e) { console.error(e); } };
    const raf = () => { if (stop) return; run(); requestAnimationFrame(raf); }; requestAnimationFrame(raf);
    let wk = null;
    try { const u = URL.createObjectURL(new Blob(["setInterval(() => postMessage(0), 33)"], { type: "text/javascript" })); wk = new Worker(u); setTimeout(() => URL.revokeObjectURL(u), 5000); wk.onmessage = () => { if (performance.now() - last > 60) run(); }; }
    catch (e) { const iv = setInterval(() => { if (performance.now() - last > 60) run(); }, 33); wk = { terminate: () => clearInterval(iv) }; }
    return () => { stop = true; if (wk) wk.terminate(); };
  }
  // can sound start without a tap? (needed to restart a recording by itself after a reload)
  async function audioAllowed() {
    try { if (navigator.userActivation && navigator.userActivation.hasBeenActive) return true; const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return false;
      const ac = new AC(); if (ac.state !== "running") await Promise.race([ac.resume(), new Promise((r) => setTimeout(r, 300))]); const ok = ac.state === "running"; ac.close(); return ok; } catch (e) { return false; }
  }
  // wait until the device is back online
  const online = () => new Promise((ok) => { if (navigator.onLine) return ok(); const f = () => { removeEventListener("online", f); clearInterval(iv); ok(); }; addEventListener("online", f); const iv = setInterval(() => { if (navigator.onLine) f(); }, 3000); });
  const sleep = (ms, signal) => new Promise((ok, no) => { const t = setTimeout(ok, ms); if (signal) signal.addEventListener("abort", () => { clearTimeout(t); no(abortErr()); }, { once: true }); });
  const fmtEta = (s) => (s == null ? "" : s < 8 ? "a few seconds left" : s < 60 ? `~${s} s left` : s < 3600 ? `~${Math.round(s / 60)} min left` : `~${(s / 3600).toFixed(1)} h left`);

  // ---------- notifications ----------
  function askNotify() { if (navigator.userActivation && !navigator.userActivation.isActive) return; try { if (localStorage.getItem("mx-notify-asked")) return; localStorage.setItem("mx-notify-asked", "1"); } catch (e) {} try { if (window.MXNative && window.MXNative.notifyPermission) window.MXNative.notifyPermission(); else if (!shell && "Notification" in window && Notification.permission === "default") Notification.requestPermission().catch(() => {}); } catch (e) {} }
  function notify(title, body, tag, fromFrame) {
    if (!isTop && !fromFrame) { try { TOPW.postMessage({ mxt: "notify", title, body, tag }, "*"); return; } catch (e) {} }
    toast(title + (body ? " · " + body : ""));
    // keep it in the bell's list, with a link back to the task
    const t = tag ? get(tag) : null;
    const kind = /fail|couldn.t|error/i.test(title) ? "error" : /attention|needs you/i.test(title) ? "attention" : /ready|done|finished|saved/i.test(title) ? "success" : "info";
    try { if (window.MXBell) MXBell.add({ title, body, kind, tag: tag || "", link: t ? (t.page || "workspace.html") + "#mxtask=" + t.id + ":open" : "", path: (t && t.data && t.data.path) || "" }); } catch (e) {}
    const P = window.MXBell ? MXBell.prefs() : { popups: true, quiet: false }; if (!P.popups || P.quiet) return;
    try { if (window.MXNative && window.MXNative.notify) window.MXNative.notify(String(title), String(body || ""));
      else if ("Notification" in window && Notification.permission === "granted" && (document.hidden || !document.hasFocus())) { const nt = new Notification(title, { body: body || "", tag: tag || undefined, icon: "icons/icon-192.png" });
        nt.onclick = () => { try { window.MXDesktop && MXDesktop.focusApp ? MXDesktop.focusApp() : window.focus(); if (t) control(t.id, "open"); } catch (e) {} nt.close(); }; } } catch (e) {}
  }
  let toastEl = null, toastT = 0;
  function toast(text) {
    if (!isTop) { try { TOPW.postMessage({ mxt: "toast", text }, "*"); } catch (e) {} return; }
    if (!document.body) return; if (!toastEl) { toastEl = document.createElement("div"); toastEl.className = "mx-ttoast"; toastEl.setAttribute("role", "status"); toastEl.setAttribute("aria-live", "polite"); document.body.appendChild(toastEl); }
    toastEl.textContent = text; toastEl.classList.add("on"); clearTimeout(toastT); toastT = setTimeout(() => toastEl.classList.remove("on"), 4200);
  }

  // ---------- pages over a running task (iframes in the top window) ----------
  const frames = [];   // { el, inst, path }
  let bgRoot = null;
  const pathOf = (u) => { try { return new URL(u, location.href).pathname.split("/").pop() || "index.html"; } catch (e) { return ""; } };
  const frameBusy = (f) => !!f.inst && read().some((t) => t.owner === f.inst && ACTIVE.has(t.state) && !stale(t));
  const mineBusy = () => [...live.values()].some((t) => !t._ended);
  function liveWork() { if (mineBusy()) return true; if (isTop) return frames.some(frameBusy); return false; }
  const bgVisible = () => frames.some((f) => !f.el.hidden);
  function ensureRoot() { if (bgRoot) return; bgRoot = document.createElement("div"); bgRoot.id = "mx-bg"; bgRoot.hidden = true; document.body.appendChild(bgRoot); }
  function showFrame(f) { ensureRoot(); for (const x of frames) x.el.hidden = x !== f; bgRoot.hidden = false; document.documentElement.classList.add("mx-bg-on");
    if (!(history.state && history.state.mxbg)) { try { history.pushState({ mxbg: 1 }, ""); } catch (e) {} } render(); }
  function openBg(url) {
    ensureRoot(); const p = pathOf(url);
    let f = frames.find((x) => x.path === p && frameBusy(x));                // that page is already open with its own task running
    if (!f) f = frames.find((x) => !x.el.hidden && !frameBusy(x));           // reuse the visible page if it has nothing running
    if (!f) f = frames.find((x) => !frameBusy(x));
    if (f && (f.path !== p || /#/.test(url))) { f.inst = null; f.path = p; f.el.src = url; }
    if (!f) { const el = document.createElement("iframe"); el.title = "MmannXdream page"; el.setAttribute("allow", "microphone; clipboard-write; fullscreen; autoplay"); el.src = url; bgRoot.appendChild(el); f = { el, inst: null, path: p }; frames.push(f); }
    showFrame(f);
  }
  function hideBg(fromPop) {
    if (!bgRoot || !bgVisible()) return; for (const f of frames.slice()) { f.el.hidden = true; if (!frameBusy(f)) { f.el.remove(); frames.splice(frames.indexOf(f), 1); } }
    bgRoot.hidden = true; document.documentElement.classList.remove("mx-bg-on");
    if (!fromPop && history.state && history.state.mxbg) { try { history.back(); } catch (e) {} } render(); try { dispatchEvent(new CustomEvent("mx-bg-closed")); } catch (e) {}
  }
  addEventListener("popstate", () => { if (isTop && bgVisible()) hideBg(true); });
  // navigation from the top page or from a page in a frame
  function navFrom(url) { const p = pathOf(url); if (p === here()) { hideBg(); const h = url.split("#")[1]; if (h && h !== location.hash.slice(1)) location.hash = h; return; } openBg(url); }
  function go(url) {
    if (!isTop) { TOPW.postMessage({ mxt: "nav", url: new URL(url, location.href).href }, "*"); return; }
    if (liveWork() || bgVisible()) navFrom(new URL(url, location.href).href); else location.href = url;
  }
  document.addEventListener("click", (e) => {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || e.button) return;
    const a = e.target.closest && e.target.closest("a[href]"); if (!a || (a.target && a.target !== "_self") || a.hasAttribute("download")) return;
    let u; try { u = new URL(a.getAttribute("href"), location.href); } catch (err) { return; }
    if (u.origin !== location.origin || !/\.html$/.test(u.pathname) || u.pathname === location.pathname) return;
    if (isTop) { if (!liveWork() && !bgVisible()) return; e.preventDefault(); navFrom(u.href); return; }
    // in a frame: going to the page underneath closes the layer; a page with its own task running keeps it and opens a new layer
    let topPath = ""; try { topPath = TOPW.location.pathname; } catch (err) {}
    if (u.pathname === topPath || liveWork()) { e.preventDefault(); TOPW.postMessage({ mxt: "nav", url: u.href }, "*"); }
  }, true);
  if (!isTop) { const hello = () => { try { TOPW.postMessage({ mxt: "inst", inst: INST, path: here() }, "*"); } catch (e) {} }; hello(); addEventListener("pageshow", hello); }
  if (isTop && !shell) addEventListener("beforeunload", (e) => { if (liveWork()) { e.preventDefault(); e.returnValue = ""; } });

  // open a task: go to the page and the place where it runs
  function openTask(t) {
    patch(t.id, (x) => { x.seen = true; });
    if (!isTop) { TOPW.MXTasks.control(t.id, "open"); return; }
    const f = frames.find((x) => x.inst && x.inst === t.owner);
    if (f) { showFrame(f); try { f.el.contentWindow.postMessage({ mxt: "open", task: t }, "*"); } catch (e) {} return; }
    if (t.page === here()) { hideBg(); try { dispatchEvent(new CustomEvent("mx-task-open", { detail: t })); } catch (e) {} return; }
    go(t.page + (ACTIVE.has(t.state) || stale(t) ? "#mxtask=" + t.id + ":resume" : "#mxtask=" + t.id + ":open"));
  }

  // ---------- the dock: pill + task panel (top window only) ----------
  const CSS = `
  #mx-bg{position:fixed;inset:0;z-index:1990;background:#05020c}#mx-bg iframe{position:absolute;inset:0;width:100%;height:100%;border:0;background:#05020c}
  html.mx-bg-on,html.mx-bg-on body{overflow:hidden}
  .mx-dock{position:fixed;z-index:2003;right:max(12px,env(safe-area-inset-right,0px));bottom:calc(env(safe-area-inset-bottom,0px) + var(--mx-dock-b,14px));display:flex;flex-direction:column;align-items:flex-end;gap:8px;font:13px/1.35 system-ui,-apple-system,"Segoe UI",sans-serif;color:#efe8ff;max-width:calc(100vw - 24px)}
  .mx-pill{display:flex;align-items:center;gap:9px;max-width:min(360px,calc(100vw - 24px));padding:8px 13px 8px 10px;border-radius:999px;border:1px solid rgba(63,224,255,.55);background:rgba(12,6,28,.94);color:inherit;font:inherit;cursor:pointer;box-shadow:0 6px 26px rgba(0,0,0,.5),0 0 18px rgba(120,90,255,.35);position:relative;overflow:hidden}
  .mx-pill .ic{font-size:16px}.mx-pill .tx{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}.mx-pill .bk{font-weight:700;color:#7fe9ff;white-space:nowrap}
  .mx-pill .pb{position:absolute;left:0;bottom:0;height:3px;background:linear-gradient(90deg,#9b6bff,#3fe0ff);transition:width .4s}
  .mx-pill.mini{padding:9px;border-color:rgba(180,150,255,.45)}.mx-pill.mini .tx{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}
  .mx-pill.warn{border-color:#ffb347}.mx-pill.ok{border-color:#4ade80}.mx-pill.bad{border-color:#ff6b6b}
  .mx-panel{width:min(400px,calc(100vw - 24px));max-height:min(64vh,560px);overflow:auto;border-radius:16px;border:1px solid rgba(180,150,255,.4);background:rgba(10,5,24,.98);box-shadow:0 18px 50px rgba(0,0,0,.6)}
  .mx-panel header{position:sticky;top:0;display:flex;align-items:center;gap:8px;padding:11px 12px;background:rgba(10,5,24,.98);border-bottom:1px solid rgba(180,150,255,.2)}
  .mx-panel header b{flex:1;font-size:14px}.mx-panel header button{border:1px solid rgba(180,150,255,.35);background:none;color:inherit;border-radius:9px;padding:4px 9px;font:inherit;font-size:12px;cursor:pointer}
  .mx-ti{padding:11px 12px;border-bottom:1px solid rgba(180,150,255,.12)}.mx-ti:last-child{border-bottom:0}
  .mx-ti .r1{display:flex;gap:8px;align-items:flex-start}.mx-ti .r1 .nm{flex:1;min-width:0;font-weight:600;overflow-wrap:anywhere}
  .mx-ti .st{font-size:11px;font-weight:700;padding:2px 7px;border-radius:999px;white-space:nowrap;background:rgba(155,107,255,.2);color:#d6c2ff}
  .mx-ti .st.running{background:rgba(63,224,255,.15);color:#7fe9ff}.mx-ti .st.done{background:rgba(74,222,128,.15);color:#86efac}.mx-ti .st.failed,.mx-ti .st.interrupted{background:rgba(255,107,107,.15);color:#ffa3a3}
  .mx-ti .st.attention,.mx-ti .st.waiting,.mx-ti .st.paused{background:rgba(255,179,71,.15);color:#ffd08a}
  .mx-ti .sg{color:#b9acd9;font-size:12px;margin-top:3px;overflow-wrap:anywhere}.mx-ti .er{color:#ffb4b4;font-size:12px;margin-top:4px;overflow-wrap:anywhere}
  .mx-ti .bar{height:5px;border-radius:9px;background:rgba(255,255,255,.1);margin-top:7px;overflow:hidden}.mx-ti .bar i{display:block;height:100%;background:linear-gradient(90deg,#9b6bff,#3fe0ff);transition:width .4s}
  .mx-ti .nums{display:flex;justify-content:space-between;color:#b9acd9;font-size:11.5px;margin-top:4px}
  .mx-ti .acts{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}.mx-ti .acts button{border:1px solid rgba(180,150,255,.4);background:rgba(155,107,255,.12);color:inherit;border-radius:9px;padding:5px 10px;font:inherit;font-size:12px;cursor:pointer;min-height:30px}
  .mx-ti .acts button.pri{border-color:rgba(63,224,255,.6);background:rgba(63,224,255,.14)}.mx-ti .acts button.dg{border-color:rgba(255,107,107,.45);background:rgba(255,107,107,.08)}
  .mx-empty{padding:16px 12px;color:#b9acd9}
  .mx-ttoast{position:fixed;z-index:2004;left:50%;top:calc(env(safe-area-inset-top,0px) + 12px);transform:translate(-50%,-140%);max-width:min(520px,calc(100vw - 24px));padding:10px 14px;border-radius:12px;background:rgba(14,8,30,.97);border:1px solid rgba(63,224,255,.5);color:#efe8ff;font:13.5px/1.4 system-ui,sans-serif;box-shadow:0 10px 30px rgba(0,0,0,.5);transition:transform .3s;pointer-events:none}
  .mx-ttoast.on{transform:translate(-50%,0)}
  .mx-pill:focus-visible,.mx-panel button:focus-visible{outline:2px solid #d6c2ff;outline-offset:2px}
  @media (prefers-reduced-motion:reduce){.mx-ttoast,.mx-pill .pb,.mx-ti .bar i{transition:none}}`;
  const STATE = { queued: "Queued", running: "Working", paused: "Paused", waiting: "Waiting", attention: "Needs you", done: "Done", failed: "Failed", cancelled: "Cancelled", interrupted: "Stopped" };
  const escH = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  let dock = null, pill = null, panel = null, baseTitle = "";
  function shown() { return read().map(view).filter((t) => ACTIVE.has(t.state) || t.state === "interrupted" || ((t.state === "done" || t.state === "failed" || t.state === "cancelled") && Date.now() - (t.ended || t.updated || 0) < 864e5)); }
  function render() {
    if (!isTop || !document.body) return;
    if (!dock) { const st = document.createElement("style"); st.textContent = CSS; document.head.appendChild(st);
      dock = document.createElement("div"); dock.className = "mx-dock"; dock.innerHTML = '<div class="mx-panel" id="mx-panel" role="region" aria-label="Background tasks" hidden></div><button type="button" class="mx-pill" id="mx-pill" aria-expanded="false" aria-controls="mx-panel" hidden></button>';
      document.body.appendChild(dock); pill = dock.querySelector(".mx-pill"); panel = dock.querySelector(".mx-panel"); baseTitle = document.title;
      pill.onclick = () => { panel.hidden = !panel.hidden; panel._hk = null; pill.setAttribute("aria-expanded", String(!panel.hidden)); render(); };
      panel.addEventListener("click", (e) => { const b = e.target.closest("button[data-c]"); if (!b) return; const id = b.dataset.id, c = b.dataset.c;
        if (c === "close") { panel.hidden = true; pill.setAttribute("aria-expanded", "false"); return; }
        if (c === "clear") { write(read().filter((t) => ACTIVE.has(t.state) && !stale(t))); changed(); return; }
        if (c === "open") { panel.hidden = true; pill.setAttribute("aria-expanded", "false"); }
        control(id, c); });
      addEventListener("keydown", (e) => { if (e.key === "Escape" && panel && !panel.hidden) { panel.hidden = true; pill.setAttribute("aria-expanded", "false"); pill.focus(); } }); }
    const list = shown(); const act = list.filter((t) => ACTIVE.has(t.state));
    const unseen = list.filter((t) => !ACTIVE.has(t.state) && !t.seen);
    // pill
    const showPill = list.length || bgVisible();
    pill.hidden = !showPill; if (!showPill) { panel.hidden = true; }
    const main = act.find((t) => t.state === "attention") || act.find((t) => t.state === "running") || act[0];
    let cls = "", ic = "⚙️", tx = "", pct = null;
    if (main) { pct = Math.round((main.progress || 0) * 100); ic = main.state === "attention" ? "⚠️" : main.state === "paused" ? "⏸" : main.state === "waiting" ? "📶" : main.icon || "⚙️"; cls = main.state === "attention" || main.state === "waiting" ? "warn" : "";
      tx = act.length > 1 ? `${act.length} tasks · ${main.title} ${pct}%` : `${main.title} · ${main.state === "running" ? pct + "%" + (main.eta != null ? " · " + fmtEta(main.eta) : "") : STATE[main.state] + (main.msg ? ": " + main.msg : "")}`; }
    else if (unseen.length) { const f = unseen.find((t) => t.state === "failed"); cls = f ? "bad" : "ok"; ic = f ? "⚠️" : "✅"; tx = f ? `${f.title} failed` : unseen.length > 1 ? `${unseen.length} tasks finished` : `${unseen[0].title} is ready`; }
    else if (list.some((t) => t.state === "interrupted")) { cls = "warn"; ic = "⏯"; tx = "A task stopped · tap to resume"; }
    else { ic = "📋"; tx = "Tasks"; cls = "mini"; }
    pill.className = "mx-pill " + cls;
    pill.innerHTML = `<span class="ic" aria-hidden="true">${ic}</span><span class="tx">${escH(tx)}</span>${bgVisible() ? '<span class="bk">Tasks</span>' : ""}${pct != null && main.state === "running" ? `<span class="pb" style="width:${pct}%"></span>` : ""}`;
    pill.setAttribute("aria-label", tx + ". Show background tasks");
    // panel: updated in place, so a button never disappears under a finger mid-tap
    if (!panel.hidden) {
      const hk = `${bgVisible()}|${list.some((t) => !ACTIVE.has(t.state))}|${list.length ? 1 : 0}`;
      if (panel._hk !== hk) { panel._hk = hk; panel.innerHTML = `<header><b>Background tasks</b>${bgVisible() ? `<button type="button" data-c="back">← Back</button>` : ""}${list.some((t) => !ACTIVE.has(t.state)) ? '<button type="button" data-c="clear">Clear finished</button>' : ""}<button type="button" data-c="close" aria-label="Close task list">✕</button></header><div class="mx-list"></div>` +
          (list.length ? "" : '<div class="mx-empty">No tasks right now. Videos, clips, filters and upscales you start show here, and keep going while you use other pages.</div>');
        const bk = panel.querySelector('[data-c="back"]'); if (bk) bk.onclick = () => { panel.hidden = true; hideBg(); }; }
      const box = panel.querySelector(".mx-list"); const want = list.slice().reverse(); const ids = new Set(want.map((t) => t.id));
      for (const el of [...box.children]) if (!ids.has(el.dataset.task)) el.remove();
      want.forEach((t, n) => { let el = box.querySelector(`[data-task="${t.id}"]`);
        if (!el) { el = document.createElement("div"); el.className = "mx-ti"; el.dataset.task = t.id; }
        if (box.children[n] !== el) box.insertBefore(el, box.children[n] || null);
        fill(el, t); });
    }
    // title shows progress
    if (main && main.state === "running") document.title = `${Math.round((main.progress || 0) * 100)}% · ${baseTitle}`; else if (baseTitle) document.title = baseTitle;
  }
  function fill(el, t) {
    const pct = Math.round((t.progress || 0) * 100); const a = ACTIVE.has(t.state);
    const key = [t.state, t.canPause, t.action, t.title].join("|");
    if (el._k !== key) { el._k = key;
      const acts = [`<button type="button" data-c="open" data-id="${t.id}" class="pri">${t.state === "done" ? "View" : "Open"}</button>`];
      if (t.state === "running" && t.canPause) acts.push(`<button type="button" data-c="pause" data-id="${t.id}">Pause</button>`);
      if (t.state === "paused" || t.state === "attention" || t.state === "interrupted") acts.push(`<button type="button" data-c="resume" data-id="${t.id}" class="pri">${t.state === "attention" ? escH(t.action || "Continue") : "Resume"}</button>`);
      if (t.state === "failed" || t.state === "cancelled") acts.push(`<button type="button" data-c="retry" data-id="${t.id}" class="pri">Retry</button>`);
      if (a || t.state === "interrupted") acts.push(`<button type="button" data-c="cancel" data-id="${t.id}" class="dg">Cancel</button>`);
      if (!a) acts.push(`<button type="button" data-c="dismiss" data-id="${t.id}">Dismiss</button>`);
      el.innerHTML = `<div class="r1"><span aria-hidden="true">${escH(t.icon)}</span><span class="nm">${escH(t.title)}</span><span class="st ${t.state}">${STATE[t.state] || t.state}</span></div>
        <div class="sg" hidden></div><div class="er" hidden></div>
        <div class="bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-label="${escH(t.title)}" hidden><i></i></div><div class="nums" hidden><span class="p"></span><span class="e"></span></div>
        <div class="acts">${acts.join("")}</div>`; }
    const sg = [t.stage, t.msg].filter(Boolean).join(" · "); const q = (c) => el.querySelector(c);
    q(".sg").hidden = !sg; q(".sg").textContent = sg; q(".er").hidden = !t.error; q(".er").textContent = t.error || "";
    const showBar = a || t.state === "done"; q(".bar").hidden = q(".nums").hidden = !showBar;
    if (showBar) { q(".bar i").style.width = pct + "%"; q(".bar").setAttribute("aria-valuenow", pct); q(".p").textContent = pct + "%"; q(".e").textContent = t.state === "running" ? fmtEta(t.eta) : t.state === "done" ? "Finished" : ""; }
  }
  let raf = 0; const schedule = () => { if (raf) return; raf = requestAnimationFrame(() => { raf = 0; render(); }); };
  if (isTop) { subs.add(schedule); setInterval(() => { if (pill && !pill.hidden) render(); }, 2000); }
  const boot = () => { render(); };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();

  window.MXTasks = { create, get, all, log, control, register, interrupted, watchInterrupted, pendingFromHash, busyWith, liveWork, store, bindPause, frameLoop, audioAllowed, online, sleep, fmtEta,
    notify, toast, go, isQuota: (e) => !!e && /quota/i.test(String(e.name) + " " + String(e.message)), openBg, hideBg, on: (f) => { subs.add(f); return () => subs.delete(f); }, isTop, ACTIVE, _inst: INST, render };
})();
