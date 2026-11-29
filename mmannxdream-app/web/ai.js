// MXAI: one client for every AI route the app supports.
//  - "handoff": your free ChatGPT / Claude account in a new tab (prompt prefilled, answer pasted back)
//  - "direct":  free API keys you entered on this device, sent only to that provider
//  - "local":   Ollama on your computer
//  - "server":  the MmannXdream Control Center server; provider keys stay server-side (needed for paid APIs)
(function () {
  const S = {
    get(k, d) { try { const v = localStorage.getItem("mx-conn:" + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem("mx-conn:" + k, JSON.stringify(v)); } catch (e) {} },
    del(k) { try { localStorage.removeItem("mx-conn:" + k); } catch (e) {} },
  };
  const TIER = { free: "Free · built in", free_tier: "Free tier · limits", account: "Opens another app", paid: "Paid", local: "Free · on your computer" };
  // accepts: MIME prefixes the route can send to the model; everything else is described by name only.
  const ROUTES = {
    "builtin":    { name: "Built-in planner", provider: "MmannXdream (offline, no AI)", kind: "builtin", tier: "free", accepts: [] },
    "chatgpt":    { name: "ChatGPT", provider: "OpenAI", kind: "handoff", tier: "account", accepts: [], url: (q) => "https://chatgpt.com/?q=" + encodeURIComponent(q) },
    "claude":     { name: "Claude", provider: "Anthropic", kind: "handoff", tier: "account", accepts: [], url: (q) => "https://claude.ai/new?q=" + encodeURIComponent(q) },
    "gemini":     { name: "Gemini", provider: "Google", kind: "direct", tier: "free_tier", def: "gemini-2.0-flash", accepts: ["image/", "application/pdf", "audio/", "video/", "text/"] },
    "openrouter": { name: "OpenRouter free models", provider: "OpenRouter", kind: "direct", tier: "free_tier", def: "", accepts: ["image/", "text/"] },
    "groq":       { name: "Groq", provider: "Groq", kind: "direct", tier: "free_tier", def: "llama-3.3-70b-versatile", accepts: ["text/"] },
    "github":     { name: "GitHub Models", provider: "GitHub", kind: "direct", tier: "free_tier", def: "openai/gpt-4o-mini", accepts: ["text/"] },
    "ollama":     { name: "Ollama", provider: "Your computer", kind: "local", tier: "local", def: "llama3.2", accepts: ["text/"] },
  };
  const SERVER_TIERS = { gemini: "free_tier", openrouter: "free_tier", groq: "free_tier", github: "free_tier", openai: "paid", anthropic: "paid" };

  const key = (id) => S.get("key:" + id, "") || (window.__mxSessionKeys || {})[id] || "";
  const model = (id) => S.get("model:" + id, ROUTES[id] ? ROUTES[id].def : "");
  const base = () => S.get("base:ollama", "http://localhost:11434");
  const server = () => S.get("server", null);           // { url, access, refresh, providers: [...] }

  function ready(id) {
    if (id.startsWith("server:")) { const s = server(); return !!(s && s.providers && s.providers.some((p) => "server:" + p.id === id && p.configured)); }
    const r = ROUTES[id]; if (!r) return false;
    return r.kind === "builtin" || r.kind === "handoff" || r.kind === "local" || !!key(id);
  }
  function list() {
    const out = Object.entries(ROUTES).map(([id, r]) => ({ id, ...r, tierLabel: TIER[r.tier], ready: ready(id), model: r.kind === "handoff" || r.kind === "builtin" ? "" : model(id) }));
    const s = server();
    if (s && s.providers) for (const p of s.providers) out.push({ id: "server:" + p.id, name: p.name, provider: "Secure server", kind: "server", tier: SERVER_TIERS[p.id] || p.tier,
      tierLabel: TIER[SERVER_TIERS[p.id] || p.tier] + " · keys on server", accepts: p.accepts, ready: p.configured, model: S.get("model:server:" + p.id, p.defaultModel), def: p.defaultModel });
    return out;
  }

  // ---------- HTTP helpers ----------
  async function handle(res, label) {
    let data = null; try { data = await res.json(); } catch (e) {}
    if (res.ok) return data || {};
    const msg = data && ((data.error && (data.error.message || data.error)) || data.message) || res.statusText;
    const err = new Error(res.status === 429 ? `${label}: free limit reached for now. Wait a little, or switch model.`
      : res.status === 401 || res.status === 403 ? `${label} rejected the key or token (${res.status}). Check it in AI connectors.`
      : `${label} error ${res.status}: ${typeof msg === "string" ? msg : JSON.stringify(msg)}`);
    err.status = res.status; err.retryable = res.status === 429 || res.status >= 500; throw err;
  }
  async function post(url, headers, body, label) {
    let res; try { res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body) }); }
    catch (e) { const err = new Error(`Couldn't reach ${label}. You may be offline, or this browser blocks direct requests to it. Try another model or the desktop app.`); err.retryable = true; throw err; }
    return handle(res, label);
  }
  const accepts = (r, mime) => (r.accepts || []).some((p) => mime.startsWith(p));
  const atobText = (b64) => { try { return decodeURIComponent(escape(atob(b64))); } catch (e) { return atob(b64); } };

  // messages: [{ role: "user"|"assistant", parts: [{type:"text",text} | {type:"file",mime,name,data(base64)}] }]
  async function chat(id, system, messages, opts = {}) {
    if (id.startsWith("server:")) return serverChat(id.slice(7), system, messages, opts);
    const r = ROUTES[id]; const m = opts.model || model(id);
    if (!r) throw new Error("Unknown model route.");
    if (r.kind === "direct" && !key(id)) { const e = new Error(`${r.name} isn't connected. Add a free key in AI connectors.`); e.setup = true; throw e; }
    if (!m) { const e = new Error(`Pick a ${r.name} model in AI connectors.`); e.setup = true; throw e; }
    if (id === "gemini") {
      const contents = messages.map((msg) => ({ role: msg.role === "assistant" ? "model" : "user", parts: msg.parts.map((p) =>
        p.type === "text" ? { text: p.text } : accepts(r, p.mime) ? { inline_data: { mime_type: p.mime, data: p.data } } : { text: `[attached: ${p.name}]` }) }));
      const d = await post(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(m)}:generateContent`, { "x-goog-api-key": key(id) },
        { systemInstruction: { parts: [{ text: system }] }, contents }, "Gemini");
      const c = d.candidates && d.candidates[0];
      if (!c || !c.content) throw new Error(d.promptFeedback && d.promptFeedback.blockReason ? "Gemini blocked this prompt: " + d.promptFeedback.blockReason : "Gemini returned no answer.");
      return { text: c.content.parts.map((p) => p.text || "").join(""), model: m, via: "Gemini" };
    }
    const oai = (msgs) => [{ role: "system", content: system }, ...msgs.map((msg) => {
      if (msg.role === "assistant") return { role: "assistant", content: msg.parts.filter((p) => p.type === "text").map((p) => p.text).join("\n") };
      const content = msg.parts.map((p) => p.type === "text" ? { type: "text", text: p.text }
        : p.mime.startsWith("image/") && accepts(r, p.mime) ? { type: "image_url", image_url: { url: `data:${p.mime};base64,${p.data}` } }
        : p.mime.startsWith("text/") ? { type: "text", text: `--- ${p.name} ---\n${atobText(p.data).slice(0, 100000)}` }
        : { type: "text", text: `[attached file this model can't read: ${p.name}]` });
      return { role: "user", content: content.every((c) => c.type === "text") ? content.map((c) => c.text).join("\n") : content };
    })];
    if (id === "ollama") {
      const d = await post(base().replace(/\/$/, "") + "/api/chat", {}, { model: m, stream: false, messages: oai(messages) }, "Ollama");
      return { text: (d.message && d.message.content) || "", model: m, via: "Ollama" };
    }
    const url = { openrouter: "https://openrouter.ai/api/v1/chat/completions", groq: "https://api.groq.com/openai/v1/chat/completions",
      github: "https://models.github.ai/inference/chat/completions" }[id];
    const d = await post(url, { Authorization: "Bearer " + key(id), ...(id === "openrouter" ? { "X-Title": "MmannXdream" } : {}) }, { model: m, messages: oai(messages) }, r.name);
    const c = d.choices && d.choices[0]; if (!c) throw new Error(r.name + " returned no answer.");
    return { text: (c.message && c.message.content) || "", model: m, via: r.name };
  }

  // ---------- secure server (Control Center) ----------
  async function serverFetch(path, init = {}, retried = false) {
    const s = server(); if (!s) throw new Error("No secure server connected.");
    let res; try { res = await fetch(s.url.replace(/\/$/, "") + path, { ...init, headers: { "Content-Type": "application/json", Authorization: "Bearer " + s.access, ...(init.headers || {}) } }); }
    catch (e) { const err = new Error("Couldn't reach your MmannXdream server."); err.retryable = true; throw err; }
    if (res.status === 401 && !retried) {
      const r = await fetch(s.url.replace(/\/$/, "") + "/v1/auth/refresh", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ refreshToken: s.refresh }) });
      if (!r.ok) { S.del("server"); throw new Error("Your server session ended. Pair this device again in Settings."); }
      const t = await r.json(); S.set("server", { ...s, access: t.accessToken, refresh: t.refreshToken });
      return serverFetch(path, init, true);
    }
    return handle(res, "Server");
  }
  async function serverChat(pid, system, messages, opts) {
    const d = await serverFetch("/v1/ai/chat", { method: "POST", body: JSON.stringify({ provider: pid, model: opts.model || S.get("model:server:" + pid, "") || undefined, system, messages }) });
    if (d.stopReason === "refusal") { const e = new Error(d.note || "The model declined this request."); throw e; }
    return { text: d.text, model: d.model, via: d.provider + " (server)" };
  }
  async function pairServer(url, code) {
    const u = url.trim().replace(/\/$/, "");
    if (!/^https:\/\//.test(u) && !/^http:\/\/(localhost|127\.0\.0\.1)/.test(u)) throw new Error("Use your server's https:// address.");
    const r = await fetch(u + "/v1/auth/pair", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code: code.trim().toUpperCase(), deviceName: "MmannXdream workspace", platform: "web" }) });
    const d = await handle(r, "Server");
    S.set("server", { url: u, access: d.accessToken, refresh: d.refreshToken });
    await refreshServerProviders(); return server();
  }
  async function refreshServerProviders() { const d = await serverFetch("/v1/ai/providers"); S.set("server", { ...server(), providers: d.providers }); return d.providers; }
  function forgetServer() { S.del("server"); }

  // where to get each free key (shown inside the app's model picker)
  const KEY_HELP = { gemini: "https://aistudio.google.com/apikey", openrouter: "https://openrouter.ai/keys", groq: "https://console.groq.com/keys", github: "https://github.com/settings/personal-access-tokens" };
  function setKey(id, k) { if (k) S.set("key:" + id, k.trim()); else S.del("key:" + id); }
  window.MXAI = { KEY_HELP, setKey, list, ready, chat, model, setModel: (id, m) => S.set("model:" + id, m), TIER, ROUTES, store: S, server, pairServer, refreshServerProviders, forgetServer, accepts: (id, mime) => {
    const r = list().find((x) => x.id === id); return !!r && accepts(r, mime); } };
})();
