// MXLib: the file library. Folders and files live in this device's IndexedDB (never uploaded).
// folders: {id, name, parent ("" = root), created}   files: {id, name, type, size, folder, created, blob, meta}
(function () {
  const DB = "mx-library", VER = 1; let dbp = null;
  function db() {
    if (!dbp) dbp = new Promise((ok, no) => { const r = indexedDB.open(DB, VER);
      r.onupgradeneeded = () => { const d = r.result; if (!d.objectStoreNames.contains("folders")) d.createObjectStore("folders", { keyPath: "id" }).createIndex("parent", "parent");
        if (!d.objectStoreNames.contains("files")) d.createObjectStore("files", { keyPath: "id" }).createIndex("folder", "folder"); };
      r.onsuccess = () => ok(r.result); r.onerror = () => { dbp = null; no(new Error("This browser blocks file storage (private mode?).")); }; });
    return dbp;
  }
  const req = (r) => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  async function tx(store, mode, fn) { const d = await db(); const t = d.transaction(store, mode); const out = await fn(t.objectStore(store)); await new Promise((ok, no) => { t.oncomplete = ok; t.onerror = () => no(t.error); t.onabort = () => no(t.error || new Error("Storage is full. Delete some files or free space on this device.")); }); return out; }
  const id = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const clean = (n, fallback) => String(n || "").replace(/[\\/:*?"<>|\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 80) || fallback;

  async function folders(parent = "") { return (await tx("folders", "readonly", (s) => req(s.index("parent").getAll(parent)))).sort((a, b) => a.name.localeCompare(b.name)); }
  async function allFolders() { return tx("folders", "readonly", (s) => req(s.getAll())); }
  async function folder(fid) { return fid ? tx("folders", "readonly", (s) => req(s.get(fid))) : null; }
  async function path(fid) { const out = []; let f = await folder(fid); let guard = 0; while (f && guard++ < 50) { out.unshift(f); f = await folder(f.parent); } return out; }
  async function createFolder(name, parent = "") {
    const n = clean(name, ""); if (!n) throw new Error("Give the folder a name.");
    if ((await folders(parent)).some((f) => f.name.toLowerCase() === n.toLowerCase())) throw new Error(`A folder called "${n}" is already here.`);
    const f = { id: id(), name: n, parent, created: Date.now() }; await tx("folders", "readwrite", (s) => req(s.put(f))); return f;
  }
  async function renameFolder(fid, name) { const f = await folder(fid); const n = clean(name, ""); if (!f || !n) throw new Error("Give the folder a name.");
    if ((await folders(f.parent)).some((x) => x.id !== fid && x.name.toLowerCase() === n.toLowerCase())) throw new Error(`A folder called "${n}" is already here.`);
    f.name = n; await tx("folders", "readwrite", (s) => req(s.put(f))); return f; }
  async function deleteFolder(fid) { // deletes the folder, its sub-folders and every file inside
    const all = await allFolders(); const kill = new Set([fid]); let grew = true; while (grew) { grew = false; for (const f of all) if (kill.has(f.parent) && !kill.has(f.id)) { kill.add(f.id); grew = true; } }
    for (const k of kill) { const fs = await files(k); for (const x of fs) await deleteFile(x.id); }
    await tx("folders", "readwrite", (s) => { for (const k of kill) s.delete(k); return null; }); return kill.size;
  }
  async function files(fid = "") { return (await tx("files", "readonly", (s) => req(s.index("folder").getAll(fid)))).sort((a, b) => b.created - a.created); }
  async function file(xid) { return tx("files", "readonly", (s) => req(s.get(xid))); }
  async function addFile(blob, name, fid = "", meta = {}) {
    const f = { id: id(), name: clean(name, "file"), type: blob.type || "application/octet-stream", size: blob.size, folder: fid, created: Date.now(), blob, meta };
    await tx("files", "readwrite", (s) => req(s.put(f))); return f;
  }
  async function updateFile(xid, patch) { const f = await file(xid); if (!f) throw new Error("File not found."); Object.assign(f, patch); if (patch.name !== undefined) f.name = clean(patch.name, f.name); await tx("files", "readwrite", (s) => req(s.put(f))); return f; }
  async function deleteFile(xid) { return tx("files", "readwrite", (s) => req(s.delete(xid))); }
  async function usage() { try { const e = await navigator.storage.estimate(); return { used: e.usage || 0, quota: e.quota || 0 }; } catch (e) { return { used: 0, quota: 0 }; } }
  async function persist() { try { return navigator.storage && navigator.storage.persist ? await navigator.storage.persist() : false; } catch (e) { return false; } }
  // Folder picker (used by "Save to library" in other pages): a small modal that returns a folder id or null.
  function pickFolder(title = "Save to library") {
    return new Promise(async (resolve) => {
      const all = await allFolders(); const kids = (p) => all.filter((f) => f.parent === p).sort((a, b) => a.name.localeCompare(b.name));
      const rows = []; const walk = (p, depth) => { for (const f of kids(p)) { rows.push({ f, depth }); walk(f.id, depth + 1); } }; walk("", 0);
      const d = document.createElement("dialog"); d.className = "mx-pick";
      d.innerHTML = `<style>.mx-pick{border:1px solid rgba(170,140,255,.5);border-radius:18px;background:#0c0620;color:#ece6ff;padding:18px;width:min(420px,calc(100vw - 32px));font:14px system-ui,sans-serif}
        .mx-pick::backdrop{background:rgba(3,1,8,.7)}.mx-pick h3{margin:0 0 10px;font-size:16px}.mx-pick .l{max-height:50vh;overflow:auto;display:flex;flex-direction:column;gap:4px;margin-bottom:10px}
        .mx-pick label{display:flex;gap:8px;align-items:center;padding:7px 10px;border-radius:10px;cursor:pointer}.mx-pick label:hover{background:rgba(155,107,255,.14)}
        .mx-pick .r{display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap}.mx-pick button,.mx-pick input[type=text]{font:inherit;border-radius:999px;border:1px solid rgba(170,140,255,.5);background:rgba(40,20,80,.55);color:inherit;padding:7px 14px}
        .mx-pick input[type=text]{border-radius:10px;flex:1;min-width:0}.mx-pick .pri{background:linear-gradient(135deg,#c9a8ff,#3fe0ff);color:#0a0418;border:0;font-weight:700}</style>
        <h3>${title}</h3><div class="l"><label><input type="radio" name="mxf" value="" checked> 🏠 Library (top level)</label>
        ${rows.map(({ f, depth }) => `<label style="padding-left:${10 + depth * 18}px"><input type="radio" name="mxf" value="${f.id}"> 📁 ${f.name.replace(/[&<>"]/g, "")}</label>`).join("")}</div>
        <div class="r" style="margin-bottom:10px"><input type="text" placeholder="New folder name" aria-label="New folder name"><button type="button" data-new>New folder</button></div>
        <div class="r"><button type="button" data-cancel>Cancel</button><button type="button" class="pri" data-ok>Save here</button></div>`;
      document.body.append(d); d.showModal();
      const done = (v) => { d.close(); d.remove(); resolve(v); };
      d.querySelector("[data-cancel]").onclick = () => done(null); d.addEventListener("cancel", (e) => { e.preventDefault(); done(null); });
      d.querySelector("[data-ok]").onclick = () => done(d.querySelector("input[name=mxf]:checked").value);
      d.querySelector("[data-new]").onclick = async () => { const inp = d.querySelector("input[type=text]"); const parent = d.querySelector("input[name=mxf]:checked").value;
        try { const f = await createFolder(inp.value, parent); done(f.id); } catch (e) { inp.setCustomValidity(e.message); inp.reportValidity(); setTimeout(() => inp.setCustomValidity(""), 2500); } };
    });
  }
  async function saveWithPicker(blob, name, meta) { const fid = await pickFolder(); if (fid === null) return null; persist(); return addFile(blob, name, fid, meta); }
  window.MXLib = { folders, allFolders, folder, path, createFolder, renameFolder, deleteFolder, files, file, addFile, updateFile, deleteFile, usage, persist, pickFolder, saveWithPicker };
})();
