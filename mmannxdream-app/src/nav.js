// Shared app chrome: page menu, hero image picker, service worker. Loaded by every page.
(function () {
  const PAGES = [["index.html", "Shadow Command (home)"], ["workspace.html", "AI video workspace"], ["progress.html", "Video factory progress"], ["downloads.html", "My downloads"], ["library.html", "File library"], ["upscaler.html", "Upscaler"], ["filters.html", "Filters"], ["globe.html", "Global Ops globe"], ["command.html", "Command center"], ["hud.html", "HUD and downloads"], ["connectors.html", "AI connectors (free)"], ["install.html", "Install on other devices"]];
  const here = location.pathname.split("/").pop() || "index.html";
  const css = `
  .mx-fab{position:fixed;z-index:1000;left:max(14px,env(safe-area-inset-left,0px));bottom:calc(env(safe-area-inset-bottom,0px) + 14px);width:46px;height:46px;border-radius:50%;
    border:1px solid rgba(180,150,255,.6);background:rgba(10,5,24,.86);color:#e6dcff;font:600 18px system-ui;cursor:pointer;box-shadow:0 0 18px rgba(140,100,255,.45)}
  .mx-menu{position:fixed;z-index:1000;left:max(14px,env(safe-area-inset-left,0px));bottom:calc(env(safe-area-inset-bottom,0px) + 70px);min-width:250px;padding:8px;
    background:rgba(10,5,24,.96);border:1px solid rgba(180,150,255,.45);box-shadow:0 0 30px rgba(140,100,255,.3);font:14px system-ui,-apple-system,Segoe UI,sans-serif}
  .mx-menu a,.mx-menu button{display:block;width:100%;text-align:left;padding:10px 12px;color:#e6dcff;text-decoration:none;background:none;border:0;font:inherit;cursor:pointer}
  .mx-menu a:hover,.mx-menu button:hover,.mx-menu a[aria-current]{background:rgba(155,107,255,.18)}
  .mx-menu hr{border:0;border-top:1px solid rgba(180,150,255,.25);margin:6px 4px}
  .mx-menu small{display:block;padding:4px 12px 8px;color:#a99bc9;font-size:12px}
  .mx-fab:focus-visible,.mx-menu a:focus-visible,.mx-menu button:focus-visible{outline:2px solid #d6c2ff;outline-offset:2px}`;
  const st = document.createElement("style"); st.textContent = css; document.head.appendChild(st);
  const fab = document.createElement("button"); fab.className = "mx-fab"; fab.type = "button"; fab.textContent = "☰"; fab.setAttribute("aria-label", "Open MmannXdream menu"); fab.setAttribute("aria-expanded", "false");
  const menu = document.createElement("nav"); menu.className = "mx-menu"; menu.hidden = true; menu.setAttribute("aria-label", "MmannXdream pages");
  menu.innerHTML = PAGES.map(([f, n]) => `<a href="${f}"${f === here ? ' aria-current="page"' : ""}>${n}</a>`).join("") +
    (document.getElementById("hero") ? `<hr><button type="button" id="mx-pick">Choose hero image…</button><button type="button" id="mx-reset">Use default hero</button><small>Your image stays on this device only.</small><input type="file" id="mx-file" accept="image/*" hidden>` : "");
  if (document.querySelector("[data-inline-nav]")) fab.hidden = true;   // pages with their own nav bar
  document.body.append(fab, menu);
  fab.onclick = () => { menu.hidden = !menu.hidden; fab.setAttribute("aria-expanded", String(!menu.hidden)); };
  addEventListener("keydown", e => { if (e.key === "Escape" && !menu.hidden) { menu.hidden = true; fab.focus(); } });

  // Opened over the workspace while it's busy (run in background): going back to the workspace returns to the running one
  if (window.top !== window) document.addEventListener("click", (e) => {
    const a = e.target.closest && e.target.closest("a[href]"); if (!a) return;
    let u; try { u = new URL(a.getAttribute("href"), location.href); } catch (err) { return; }
    if (/workspace\.html$/.test(u.pathname)) { e.preventDefault(); e.stopPropagation(); parent.postMessage({ mx: "workspace", hash: u.hash }, "*"); }
  }, true);

  // hero image: stored locally, never uploaded
  const hero = document.getElementById("hero");
  const KEY = "mx-hero-image";
  function apply() { try { const v = localStorage.getItem(KEY); if (v && hero) hero.style.setProperty("--hero", `url(${v})`); } catch (e) {} }
  apply();
  if (hero) {
    const file = document.getElementById("mx-file");
    document.getElementById("mx-pick").onclick = () => file.click();
    document.getElementById("mx-reset").onclick = () => { try { localStorage.removeItem(KEY); } catch (e) {} location.reload(); };
    file.onchange = () => {
      const f = file.files && file.files[0]; if (!f) return;
      const img = new Image(); img.onload = () => {
        const max = 1000, k = Math.min(1, max / Math.max(img.width, img.height));
        const c = document.createElement("canvas"); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
        const data = c.toDataURL("image/jpeg", 0.86);
        try { localStorage.setItem(KEY, data); } catch (e) { alert("That image is too large to store on this device."); return; }
        apply(); menu.hidden = true;
      };
      img.src = URL.createObjectURL(f);
    };
  }
  if ("serviceWorker" in navigator && location.protocol !== "file:") navigator.serviceWorker.register("sw.js").catch(() => {});
})();
