// MXBell: the notification bell at the top of every page. It lists what the app told you (videos ready, downloads saved,
// tasks that need you), newest first, with an unread count. Everything stays on this device (localStorage "mx-notes").
(function () {
  if (window.MXBell) return;
  const KEY = "mx-notes", MAX = 60;
  const read = () => { try { const v = JSON.parse(localStorage.getItem(KEY) || "[]"); return Array.isArray(v) ? v : []; } catch (e) { return []; } };
  const write = (L) => { try { localStorage.setItem(KEY, JSON.stringify(L.slice(-MAX))); } catch (e) {} };
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ago = (t) => { const s = Math.round((Date.now() - t) / 1000); return s < 60 ? "just now" : s < 3600 ? Math.floor(s / 60) + " min ago" : s < 86400 ? Math.floor(s / 3600) + " h ago" : new Date(t).toLocaleDateString([], { day: "numeric", month: "short" }); };
  // kinds: success (ready), error (failed), attention (needs you), download (saved a file), info
  const KIND = { success: { icon: "✅", col: "#4ade80", name: "Ready" }, error: { icon: "⚠️", col: "#ff6b8b", name: "Failed" }, attention: { icon: "✋", col: "#ffb347", name: "Needs you" },
    download: { icon: "⬇️", col: "#3fe0ff", name: "Download" }, info: { icon: "🔔", col: "#b58cff", name: "Info" } };
  const PKEY = "mx-notes-pref";
  const prefs = () => { try { return Object.assign({ popups: true, sound: false, quiet: false }, JSON.parse(localStorage.getItem(PKEY) || "{}")); } catch (e) { return { popups: true, sound: false, quiet: false }; } };
  const setPref = (k, v) => { const p = prefs(); p[k] = v; try { localStorage.setItem(PKEY, JSON.stringify(p)); } catch (e) {} };
  function chime() {   // a soft two-note chime, made in the browser (no sound file)
    try { const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return; const ac = new AC(); const t = ac.currentTime;
      [[880, 0], [1320, 0.12]].forEach(([f, d]) => { const o = ac.createOscillator(), g = ac.createGain(); o.type = "sine"; o.frequency.value = f; g.gain.setValueAtTime(0, t + d); g.gain.linearRampToValueAtTime(0.12, t + d + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + d + 0.45); o.connect(g).connect(ac.destination); o.start(t + d); o.stop(t + d + 0.5); });
      setTimeout(() => ac.close(), 900); } catch (e) {}
  }
  const subs = new Set(); const changed = () => subs.forEach((f) => { try { f(); } catch (e) {} });

  // add a notification: {title, body, link, icon}; the same tag within 5 s replaces the last one (no duplicates)
  function add(n) {
    const L = read(); const now = Date.now(); const prev = L[L.length - 1];
    const rec = { id: now.toString(36) + Math.random().toString(36).slice(2, 5), t: now, title: String(n.title || "").slice(0, 120), body: String(n.body || "").slice(0, 240),
      link: n.link || "", kind: KIND[n.kind] ? n.kind : "info", icon: n.icon || "", tag: n.tag || "", path: n.path || "", read: false };
    if (prev && prev.title === rec.title && prev.body === rec.body && now - prev.t < 5000) return prev;
    if (rec.tag) { const i = L.findIndex((x) => x.tag === rec.tag && now - x.t < 5000); if (i >= 0) L.splice(i, 1); }
    L.push(rec); write(L); changed(); if (prefs().sound && !prefs().quiet) chime(); return rec;
  }
  const all = () => read().slice().reverse();
  const unread = () => read().filter((n) => !n.read).length;
  function markAll() { const L = read(); L.forEach((n) => (n.read = true)); write(L); changed(); }
  function markOne(id) { const L = read(); const n = L.find((x) => x.id === id); if (n && !n.read) { n.read = true; write(L); changed(); } return n; }
  function clear() { write([]); changed(); }
  addEventListener("storage", (e) => { if (e.key === KEY) changed(); });

  // ---------- the bell ----------
  const CSS = `
  button.mx-bell.mx-bell{box-shadow:none;transform:none;letter-spacing:0;backdrop-filter:none;position:relative;flex:0 0 auto;width:40px;height:40px;border-radius:50%;border:1px solid rgba(170,140,255,.45);background:rgba(20,10,44,.72);color:#efe8ff;display:grid;place-items:center;cursor:pointer;padding:0;font:inherit}
  button.mx-bell.mx-bell:hover{border-color:rgba(63,224,255,.7);background:rgba(20,10,44,.72);transform:none;box-shadow:none}.mx-bell:focus-visible{outline:2px solid #3fe0ff;outline-offset:2px}
  .mx-bell svg{width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
  .mx-bell .n{position:absolute;top:-4px;right:-4px;min-width:19px;height:19px;padding:0 5px;border-radius:999px;background:#ff4d6d;color:#fff;font:700 11px/19px system-ui,sans-serif;text-align:center;box-shadow:0 0 0 2px #05020c}
  .mx-bell.ring svg{animation:mxring .9s ease}@keyframes mxring{0%,100%{transform:rotate(0)}20%{transform:rotate(16deg)}40%{transform:rotate(-14deg)}60%{transform:rotate(9deg)}80%{transform:rotate(-5deg)}}
  button.mx-bell.mx-bell.float{position:fixed;z-index:1500;top:calc(env(safe-area-inset-top,0px) + 12px);right:max(12px,env(safe-area-inset-right,0px));box-shadow:0 6px 22px rgba(0,0,0,.45)}
  .mx-np{position:fixed;z-index:2100;width:min(380px,calc(100vw - 20px));max-height:min(560px,calc(100vh - 90px));display:flex;flex-direction:column;border:1px solid rgba(170,140,255,.5);border-radius:18px;background:rgba(12,6,28,.97);
    backdrop-filter:blur(14px);box-shadow:0 18px 60px rgba(0,0,0,.6);color:#efe8ff;font:14px/1.45 system-ui,-apple-system,"Segoe UI",sans-serif;overflow:hidden}
  .mx-np .hd{display:flex;align-items:center;gap:8px;padding:12px 14px;border-bottom:1px solid rgba(170,140,255,.2)}.mx-np .hd b{flex:1;font-size:15px}
  .mx-np .hd button,.mx-np .ft button,.mx-np .ft a{font:12.5px system-ui,sans-serif;color:#cdbfff;background:none;border:0;cursor:pointer;padding:6px 8px;border-radius:8px;text-decoration:none}
  .mx-np .hd button:hover,.mx-np .ft button:hover,.mx-np .ft a:hover{background:rgba(155,107,255,.16);color:#fff}
  .mx-np .ls{overflow:auto;flex:1}.mx-np .it{display:grid;grid-template-columns:30px minmax(0,1fr);gap:10px;padding:11px 14px;border-bottom:1px solid rgba(170,140,255,.1);cursor:pointer;text-decoration:none;color:inherit}
  .mx-np .it:hover,.mx-np .it:focus-visible{background:rgba(155,107,255,.1);outline:0}.mx-np .it .ic{font-size:18px;line-height:28px;text-align:center}
  .mx-np .it.new{background:rgba(63,224,255,.06)}.mx-np .it.new .tt::after{content:"";display:inline-block;width:7px;height:7px;border-radius:50%;background:#3fe0ff;margin-left:7px;vertical-align:middle}
  .mx-np .tt{font-weight:600;font-size:13.5px}.mx-np .bd{color:#b9add8;font-size:12.5px;overflow-wrap:anywhere}.mx-np .tm{color:#8a7fae;font-size:11.5px;margin-top:2px}
  .mx-np.mx-np .tabs{display:flex;gap:4px;padding:8px 12px 0;margin:0;border:0;background:none;box-shadow:none;border-radius:0;width:auto}.mx-np.mx-np .tabs button{flex:0 0 auto;width:auto;min-height:0;box-shadow:none;font:600 12.5px system-ui,sans-serif;color:#b9add8;background:none;border:1px solid transparent;border-radius:999px;padding:5px 12px;cursor:pointer}
  .mx-np.mx-np .tabs button[aria-selected=true]{color:#fff;border-color:rgba(63,224,255,.55);background:rgba(63,224,255,.1)}
  .mx-np .gp{padding:10px 14px 4px;font:600 11px system-ui,sans-serif;letter-spacing:.12em;text-transform:uppercase;color:#8a7fae}
  .mx-np .it .ic{width:30px;height:30px;border-radius:50%;display:grid;place-items:center;font-size:15px;line-height:1;border:1px solid var(--k,#b58cff);background:color-mix(in srgb,var(--k,#b58cff) 14%,transparent)}
  .mx-np .it .ac{margin-top:6px;display:flex;gap:6px}.mx-np .it .ac button{font:600 12px system-ui,sans-serif;color:#0a0418;background:linear-gradient(135deg,#c9a8ff,#3fe0ff);border:0;border-radius:999px;padding:4px 11px;cursor:pointer}
  .mx-np .pf{padding:10px 14px;border-top:1px solid rgba(170,140,255,.2);display:flex;flex-direction:column;gap:8px;font-size:13px}.mx-np .pf label{display:grid;grid-template-columns:18px minmax(0,1fr);gap:2px 10px;align-items:center;cursor:pointer;color:#efe8ff}
  .mx-np.mx-np .pf input{appearance:auto;-webkit-appearance:checkbox;position:static;opacity:1;width:16px;height:16px;margin:0;accent-color:#3fe0ff;grid-row:span 2}
  .mx-np .pf small{grid-column:2;color:#8a7fae;font-size:11.5px}
  .mx-np .em{padding:30px 18px;text-align:center;color:#a99bc9;font-size:13.5px}
  .mx-np .ft{display:flex;justify-content:space-between;gap:6px;padding:8px 10px;border-top:1px solid rgba(170,140,255,.2)}
  @media (prefers-reduced-motion:reduce){.mx-bell.ring svg{animation:none}}`;
  const ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9a6 6 0 0 1 12 0c0 5 2 6.5 2 6.5H4S6 14 6 9z"/><path d="M10 19a2 2 0 0 0 4 0"/></svg>';
  let btn = null, panel = null, lastN = -1;

  function place() {   // in the page's own top bar when it has one, otherwise a round button in the top-right corner
    const slot = document.querySelector("[data-mx-bell]"); if (slot) return slot.appendChild(btn);
    const h = [...document.querySelectorAll("body > header, body > main > header:first-child, .dk-top")].find((x) => { const r = x.getBoundingClientRect(), cs = getComputedStyle(x); return r.top < 30 && r.height > 0 && r.height < 140 && cs.display.includes("flex"); });
    if (h) { const av = h.querySelector(".dk-av"), t1 = h.querySelector(":scope > h1");
      if (av) h.insertBefore(btn, av); else if (t1 && innerWidth < 600) t1.after(btn); else h.appendChild(btn); }   // phones: next to the title so it stays on the first row
    else { btn.classList.add("float"); document.body.appendChild(btn); }
  }
  function badge() {
    if (!btn) return; const n = unread();
    btn.innerHTML = ICON + (n ? `<span class="n">${n > 99 ? "99+" : n}</span>` : "");
    btn.setAttribute("aria-label", n ? `Notifications, ${n} unread` : "Notifications");
    if (lastN >= 0 && n > lastN) { btn.classList.remove("ring"); void btn.offsetWidth; btn.classList.add("ring"); }
    lastN = n; if (panel) fill();
    try { if (window.MXDesktop && MXDesktop.setBadge && (!window.MXTasks || MXTasks.isTop)) MXDesktop.setBadge(n); } catch (e) {}
    try { if (navigator.setAppBadge && (!window.MXTasks || MXTasks.isTop)) (n ? navigator.setAppBadge(n) : navigator.clearAppBadge()).catch(() => {}); } catch (e) {}   // installed web app icon
  }
  let tab = "all";
  const clean = (t) => String(t).replace(/^(?:\p{Extended_Pictographic}|\uFE0F|\u200D)+\s*/u, "");   // the kind icon already shows it
  const day = (t) => { const d = new Date(t), n = new Date(); const k = (x) => x.getFullYear() * 400 + x.getMonth() * 32 + x.getDate(); return k(d) === k(n) ? "Today" : k(d) === k(new Date(n - 864e5)) ? "Yesterday" : "Earlier"; };
  function fill() {
    const L = all().filter((n) => tab === "all" || !n.read); let g = "";
    panel.querySelectorAll(".tabs button").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.tab === tab)));
    panel.querySelector('[data-tab="unread"]').textContent = "Unread" + (unread() ? " (" + unread() + ")" : "");
    panel.querySelector(".ls").innerHTML = L.length ? L.map((n) => { const k = KIND[n.kind] || KIND.info; const gh = day(n.t) !== g ? `<div class="gp">${(g = day(n.t))}</div>` : "";
      const act = n.path && window.MXDesktop && window.MXDesktop.expReveal ? `<div class="ac"><button type="button" data-reveal="${esc(n.path)}">Show in folder</button></div>` : "";
      return gh + `<a class="it${n.read ? "" : " new"}" href="${esc(n.link || "#")}" data-id="${n.id}" style="--k:${k.col}"><span class="ic" aria-hidden="true">${esc(n.icon || k.icon)}</span><span><div class="tt">${esc(clean(n.title))}</div>${n.body ? `<div class="bd">${esc(n.body)}</div>` : ""}<div class="tm">${k.name} · ${ago(n.t)}</div>${act}</span></a>`; }).join("")
      : `<div class="em">${tab === "unread" ? "You're all caught up." : "No notifications yet.<br>When a video is ready, a download is saved or a task needs you, it shows up here."}</div>`;
    const P = prefs(); panel.querySelector("[data-pref=popups]").checked = P.popups; panel.querySelector("[data-pref=sound]").checked = P.sound; panel.querySelector("[data-pref=quiet]").checked = P.quiet;
    panel.querySelector("[data-all]").disabled = !L.some((n) => !n.read);
    const perm = panel.querySelector("[data-perm]"); perm.hidden = !("Notification" in window) || window.MXNative || window.MXDesktop || Notification.permission !== "default";
  }
  function open() {
    if (panel) return close();
    panel = document.createElement("div"); panel.className = "mx-np"; panel.setAttribute("role", "dialog"); panel.setAttribute("aria-label", "Notifications");
    panel.innerHTML = `<div class="hd"><b>Notifications</b><button type="button" data-all>Mark all as read</button><button type="button" data-set aria-label="Notification settings" aria-expanded="false">⚙</button><button type="button" data-x aria-label="Close notifications">✕</button></div>
      <div class="tabs" role="tablist"><button type="button" role="tab" data-tab="all">All</button><button type="button" role="tab" data-tab="unread">Unread</button></div><div class="ls"></div>
      <div class="pf" hidden><label><input type="checkbox" data-pref="popups"> Pop-up alerts on this device <small>(when the app is in the background)</small></label><label><input type="checkbox" data-pref="sound"> Play a sound</label><label><input type="checkbox" data-pref="quiet"> Do not disturb <small>(keep the list, no pop-ups or sound)</small></label></div>
      <div class="ft"><a href="downloads.html">My downloads</a><span><button type="button" data-perm hidden>Turn on alerts</button><button type="button" data-clear>Clear all</button></span></div>`;
    document.body.appendChild(panel); fill();
    const r = btn.getBoundingClientRect(), w = panel.offsetWidth; panel.style.top = Math.round(r.bottom + 10) + "px";
    panel.style.left = Math.max(10, Math.min(innerWidth - w - 10, Math.round(r.right + 6 - w))) + "px";
    panel.addEventListener("change", (e) => { const c = e.target.closest("[data-pref]"); if (c) setPref(c.dataset.pref, c.checked); });
    panel.addEventListener("click", (e) => {
      const rv = e.target.closest("[data-reveal]"); if (rv) { e.preventDefault(); e.stopPropagation(); Promise.resolve(window.MXDesktop.expReveal(rv.dataset.reveal)).catch(() => {}); return; }
      const tb = e.target.closest("[data-tab]"); if (tb) { tab = tb.dataset.tab; fill(); return; }
      const st = e.target.closest("[data-set]"); if (st) { const pf = panel.querySelector(".pf"); pf.hidden = !pf.hidden; st.setAttribute("aria-expanded", String(!pf.hidden)); return; }
      const it = e.target.closest(".it"); if (it) { const n = markOne(it.dataset.id); e.preventDefault(); close(); if (!n || !n.link) return; const m = /#mxtask=(\w+):open/.exec(n.link);
        if (m && window.MXTasks && MXTasks.get(m[1])) MXTasks.control(m[1], "open"); else if (m) toast2("That task is no longer in the list."); else (window.MXTasks ? MXTasks.go(n.link) : (location.href = n.link)); return; }
      if (e.target.closest("[data-all]")) markAll(); else if (e.target.closest("[data-clear]")) clear(); else if (e.target.closest("[data-x]")) close();
      else if (e.target.closest("[data-perm]")) Notification.requestPermission().then(fill, fill);
    });
    btn.setAttribute("aria-expanded", "true"); (panel.querySelector(".it") || panel.querySelector("[data-x]")).focus();
  }
  const toast2 = (t) => (window.MXTasks ? MXTasks.toast(t) : null);
  function close() { if (!panel) return; panel.remove(); panel = null; if (btn) { btn.setAttribute("aria-expanded", "false"); } }
  document.addEventListener("click", (e) => { if (panel && !panel.contains(e.target) && !(btn && btn.contains(e.target))) close(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && panel) { close(); btn && btn.focus(); } });
  addEventListener("resize", close);
  function mount() {
    if (btn || document.querySelector("[data-no-bell]")) return;
    const st = document.createElement("style"); st.textContent = CSS; document.head.appendChild(st);
    btn = document.createElement("button"); btn.type = "button"; btn.className = "mx-bell"; btn.setAttribute("aria-haspopup", "dialog"); btn.setAttribute("aria-expanded", "false");
    btn.onclick = (e) => { e.stopPropagation(); open(); };
    place(); badge(); subs.add(badge); setInterval(() => panel && fill(), 30000);
  }
  // pages build their top bar when they load, so the bell goes in after that
  if (document.readyState === "complete") setTimeout(mount, 0); else addEventListener("load", () => setTimeout(mount, 0));
  window.MXBell = { add, all, unread, markAll, clear, prefs, KIND, on: (f) => { subs.add(f); return () => subs.delete(f); } };
})();
