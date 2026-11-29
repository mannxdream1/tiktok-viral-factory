// Server-side AI routing. Provider keys live only in Worker secrets (never sent to clients).
import Anthropic from "@anthropic-ai/sdk";
import type { Env } from "../env";
import { ApiError, badRequest } from "./errors";

export type Tier = "free" | "free_tier" | "paid";
export interface Part { type: "text"; text: string }
export interface FilePart { type: "file"; mime: string; name: string; data: string } // base64, no data: prefix
export interface ChatMessage { role: "user" | "assistant"; parts: (Part | FilePart)[] }
export interface ChatRequest { provider: string; model?: string; system: string; messages: ChatMessage[]; maxTokens?: number }
export interface ChatResult { text: string; provider: string; model: string; stopReason?: string; note?: string }

interface Provider {
  name: string; tier: Tier; defaultModel: string; key: (e: Env) => string | undefined;
  accepts: string[];                                   // MIME prefixes this route can send to the model
  chat: (key: string, model: string, req: ChatRequest) => Promise<ChatResult>;
}

const textOf = (m: ChatMessage) => m.parts.map((p) => (p.type === "text" ? p.text : `[attached file: ${p.name} (${p.mime})]`)).join("\n");

async function upstream(url: string, init: RequestInit, label: string): Promise<any> {
  let res: Response;
  try { res = await fetch(url, init); } catch { throw new ApiError(502, "upstream_unreachable", `${label} could not be reached.`); }
  const body: any = await res.json().catch(() => ({}));
  if (res.ok) return body;
  if (res.status === 429) throw new ApiError(429, "provider_rate_limited", `${label}: free limit reached for now. Try again later or switch model.`);
  if (res.status === 401 || res.status === 403) throw new ApiError(502, "provider_key_rejected", `${label} rejected the server's API key. Check the Worker secret.`);
  const msg = body?.error?.message ?? body?.message ?? res.statusText;
  throw new ApiError(502, "provider_error", `${label} error ${res.status}: ${String(msg).slice(0, 300)}`);
}

// OpenAI-compatible chat completions (OpenRouter, Groq, GitHub Models, OpenAI). Images go as data URLs; other files as text notes.
function openaiCompat(url: string, label: string, extraHeaders: Record<string, string> = {}) {
  return async (key: string, model: string, req: ChatRequest): Promise<ChatResult> => {
    const messages: any[] = [{ role: "system", content: req.system }];
    for (const m of req.messages) {
      const content: any[] = [];
      for (const p of m.parts) {
        if (p.type === "text") content.push({ type: "text", text: p.text });
        else if (p.mime.startsWith("image/") && m.role === "user") content.push({ type: "image_url", image_url: { url: `data:${p.mime};base64,${p.data}` } });
        else if (p.mime.startsWith("text/")) content.push({ type: "text", text: `--- ${p.name} ---\n${atob(p.data).slice(0, 100_000)}` });
        else content.push({ type: "text", text: `[attached file the model can't read: ${p.name} (${p.mime})]` });
      }
      messages.push({ role: m.role, content: m.role === "assistant" ? textOf(m) : content });
    }
    const r = await upstream(url, { method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", ...extraHeaders },
      body: JSON.stringify({ model, messages, max_tokens: req.maxTokens ?? 8000 }) }, label);
    const c = r.choices?.[0];
    if (!c) throw new ApiError(502, "provider_empty", `${label} returned no answer.`);
    return { text: c.message?.content ?? "", provider: label, model, stopReason: c.finish_reason };
  };
}

export const PROVIDERS: Record<string, Provider> = {
  gemini: { name: "Google Gemini", tier: "free_tier", defaultModel: "gemini-2.0-flash", key: (e) => e.GEMINI_API_KEY,
    accepts: ["image/", "application/pdf", "audio/", "video/", "text/"],
    async chat(key, model, req) {
      const contents = req.messages.map((m) => ({ role: m.role === "assistant" ? "model" : "user",
        parts: m.parts.map((p) => (p.type === "text" ? { text: p.text } : { inline_data: { mime_type: p.mime, data: p.data } })) }));
      const r = await upstream(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
        { method: "POST", headers: { "x-goog-api-key": key, "Content-Type": "application/json" },
          body: JSON.stringify({ systemInstruction: { parts: [{ text: req.system }] }, contents }) }, "Gemini");
      const c = r.candidates?.[0];
      if (!c?.content) throw new ApiError(502, "provider_empty", r.promptFeedback?.blockReason ? `Gemini blocked the prompt: ${r.promptFeedback.blockReason}` : "Gemini returned no answer.");
      return { text: c.content.parts.map((p: any) => p.text ?? "").join(""), provider: "Gemini", model, stopReason: c.finishReason };
    } },
  openrouter: { name: "OpenRouter", tier: "free_tier", defaultModel: "meta-llama/llama-3.3-70b-instruct:free", key: (e) => e.OPENROUTER_API_KEY,
    accepts: ["image/", "text/"], chat: openaiCompat("https://openrouter.ai/api/v1/chat/completions", "OpenRouter", { "X-Title": "MmannXdream" }) },
  groq: { name: "Groq", tier: "free_tier", defaultModel: "llama-3.3-70b-versatile", key: (e) => e.GROQ_API_KEY,
    accepts: ["text/"], chat: openaiCompat("https://api.groq.com/openai/v1/chat/completions", "Groq") },
  github: { name: "GitHub Models", tier: "free_tier", defaultModel: "openai/gpt-4o-mini", key: (e) => e.GITHUB_MODELS_TOKEN,
    accepts: ["image/", "text/"], chat: openaiCompat("https://models.github.ai/inference/chat/completions", "GitHub Models") },
  openai: { name: "OpenAI API (ChatGPT models)", tier: "paid", defaultModel: "gpt-4o-mini", key: (e) => e.OPENAI_API_KEY,
    accepts: ["image/", "text/"], chat: openaiCompat("https://api.openai.com/v1/chat/completions", "OpenAI") },
  anthropic: { name: "Anthropic API (Claude models)", tier: "paid", defaultModel: "claude-opus-5-5", key: (e) => e.ANTHROPIC_API_KEY,
    accepts: ["image/", "application/pdf", "text/"],
    async chat(key, model, req) {
      const client = new Anthropic({ apiKey: key, maxRetries: 1 });
      const messages: Anthropic.Beta.BetaMessageParam[] = req.messages.map((m) => {
        if (m.role === "assistant") return { role: "assistant", content: textOf(m) };
        const content: Anthropic.Beta.BetaContentBlockParam[] = [];
        for (const p of m.parts) {                       // documents/images before the text that refers to them
          if (p.type === "text") continue;
          if (p.mime === "application/pdf") content.push({ type: "document", source: { type: "base64", media_type: "application/pdf", data: p.data } });
          else if (/^image\/(png|jpeg|gif|webp)$/.test(p.mime)) content.push({ type: "image", source: { type: "base64", media_type: p.mime as "image/png", data: p.data } });
          else if (p.mime.startsWith("text/")) content.push({ type: "text", text: `--- ${p.name} ---\n${atob(p.data).slice(0, 100_000)}` });
          else content.push({ type: "text", text: `[attached file the model can't read: ${p.name} (${p.mime})]` });
        }
        for (const p of m.parts) if (p.type === "text") content.push({ type: "text", text: p.text });
        return { role: "user", content };
      });
      try {
        const res = await client.beta.messages.create({
          model, max_tokens: req.maxTokens ?? 16000, system: req.system, messages,
          // On a safety decline, re-run on Anthropic's default fallback route instead of stopping.
          betas: ["server-side-fallback-2026-07-01"], fallbacks: "default",
        } as Anthropic.Beta.MessageCreateParamsNonStreaming);
        const text = res.content.map((b) => (b.type === "text" ? b.text : "")).join("");
        if (res.stop_reason === "refusal") return { text, provider: "Anthropic", model: res.model, stopReason: "refusal", note: "Claude declined this request." };
        return { text, provider: "Anthropic", model: res.model, stopReason: res.stop_reason ?? undefined };
      } catch (err) {
        if (err instanceof Anthropic.RateLimitError) throw new ApiError(429, "provider_rate_limited", "Anthropic: rate limit reached. Try again shortly.");
        if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError) throw new ApiError(502, "provider_key_rejected", "Anthropic rejected the server's API key.");
        if (err instanceof Anthropic.BadRequestError) throw new ApiError(502, "provider_error", `Anthropic: ${err.message.slice(0, 300)}`);
        if (err instanceof Anthropic.APIError) throw new ApiError(502, "provider_error", `Anthropic error ${err.status ?? ""}`.trim());
        throw new ApiError(502, "upstream_unreachable", "Anthropic could not be reached.");
      }
    } },
};

export function providerList(env: Env) {
  return Object.entries(PROVIDERS).map(([id, p]) => ({ id, name: p.name, tier: p.tier, defaultModel: p.defaultModel, accepts: p.accepts, configured: !!p.key(env) }));
}

export async function routeChat(env: Env, req: ChatRequest): Promise<ChatResult> {
  const p = PROVIDERS[req.provider];
  if (!p) throw badRequest(`Unknown provider "${req.provider}".`);
  const key = p.key(env);
  if (!key) throw new ApiError(409, "provider_not_configured", `${p.name} isn't set up on the server. Add its key as a Worker secret.`);
  return p.chat(key, req.model || p.defaultModel, req);
}
