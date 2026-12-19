import { afterEach, describe, expect, it, vi } from "vitest";
import { agentToken, call, pair } from "./helpers";

const IMG = btoa("fake-png-bytes");
const PDF = btoa("%PDF-1.4 fake");
const body = (provider: string, parts: any[] = [{ type: "text", text: "Write a 30s script" }]) => ({
  provider, system: "You are MmannXdream.", messages: [{ role: "user", parts }],
});
function stubFetch(handler: (url: string, init: any) => Response) {
  const calls: { url: string; init: any }[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input: any, init?: any) => {
    const url = typeof input === "string" ? input : input.url;
    const req = typeof input === "string" ? init : { method: input.method, headers: input.headers, body: init?.body ?? (await input.clone().text()) };
    calls.push({ url, init: req ?? init });
    return handler(url, req ?? init);
  });
  return calls;
}
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { "Content-Type": "application/json" } });
const header = (init: any, name: string) => (init.headers instanceof Headers ? init.headers.get(name) : Object.entries(init.headers ?? {}).find(([k]) => k.toLowerCase() === name)?.[1]);

afterEach(() => vi.restoreAllMocks());

describe("AI routing", () => {
  it("lists providers with tiers and configured flags, never keys", async () => {
    const { accessToken } = await pair("owner");
    const r = await call("GET", "/v1/ai/providers", { token: accessToken });
    expect(r.status).toBe(200);
    const byId = Object.fromEntries(r.body.providers.map((p: any) => [p.id, p]));
    expect(byId.gemini).toMatchObject({ tier: "free_tier", configured: true });
    expect(byId.anthropic).toMatchObject({ tier: "paid", configured: true });
    expect(byId.openrouter.configured).toBe(false);
    expect(JSON.stringify(r.body)).not.toContain("test-gemini-key");
  });

  it("only the owner can run AI requests", async () => {
    const viewer = await pair("viewer");
    expect((await call("POST", "/v1/ai/chat", { token: viewer.accessToken, body: body("gemini") })).status).toBe(403);
    const agent = await agentToken("ops-commander");
    expect((await call("POST", "/v1/ai/chat", { token: agent, body: body("gemini") })).status).toBe(403);
    expect((await call("POST", "/v1/ai/chat", { body: body("gemini") })).status).toBe(401);
  });

  it("routes Gemini with the server key and inline files", async () => {
    const { accessToken } = await pair("owner");
    const calls = stubFetch(() => json({ candidates: [{ content: { parts: [{ text: "Hook: shh, the cloud sleeps." }] }, finishReason: "STOP" }] }));
    const r = await call("POST", "/v1/ai/chat", { token: accessToken, body: body("gemini", [
      { type: "file", mime: "image/png", name: "ref.png", data: IMG }, { type: "text", text: "Use this mood" }]) });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ text: "Hook: shh, the cloud sleeps.", model: "gemini-2.0-flash" });
    expect(calls[0]!.url).toContain("generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent");
    expect(header(calls[0]!.init, "x-goog-api-key")).toBe("test-gemini-key");
    const sent = JSON.parse(calls[0]!.init.body);
    expect(sent.contents[0].parts[0]).toEqual({ inline_data: { mime_type: "image/png", data: IMG } });
    expect(JSON.stringify(r.body)).not.toContain("test-gemini-key");
  });

  it("routes Claude through the Anthropic SDK with PDF before text and refusal fallbacks on", async () => {
    const { accessToken } = await pair("owner");
    const calls = stubFetch(() => json({ id: "msg_1", type: "message", role: "assistant", model: "claude-opus-5-5",
      content: [{ type: "text", text: "Scene 1: a sleepy cloud." }], stop_reason: "end_turn", stop_sequence: null,
      usage: { input_tokens: 10, output_tokens: 5 } }));
    const r = await call("POST", "/v1/ai/chat", { token: accessToken, body: body("anthropic", [
      { type: "text", text: "Plan this brief" }, { type: "file", mime: "application/pdf", name: "brief.pdf", data: PDF }]) });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ text: "Scene 1: a sleepy cloud.", model: "claude-opus-5-5", stopReason: "end_turn" });
    expect(calls[0]!.url).toContain("api.anthropic.com/v1/messages");
    // SDK 1.x sends the API key as a bearer token
    expect(header(calls[0]!.init, "authorization")).toBe("Bearer test-anthropic-key");
    expect(String(header(calls[0]!.init, "anthropic-beta"))).toContain("server-side-fallback-2026-07-01");
    const sent = JSON.parse(calls[0]!.init.body);
    expect(sent).toMatchObject({ model: "claude-opus-5-5", max_tokens: 16000, fallbacks: "default", system: "You are MmannXdream." });
    expect(sent.messages[0].content.map((b: any) => b.type)).toEqual(["document", "text"]);
  });

  it("reports a refusal instead of an empty answer", async () => {
    const { accessToken } = await pair("owner");
    stubFetch(() => json({ id: "msg_2", type: "message", role: "assistant", model: "claude-opus-5-5", content: [], stop_reason: "refusal",
      stop_sequence: null, stop_details: { type: "refusal", category: null, explanation: null }, usage: { input_tokens: 1, output_tokens: 0 } }));
    const r = await call("POST", "/v1/ai/chat", { token: accessToken, body: body("anthropic") });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ stopReason: "refusal", note: "Claude declined this request." });
  });

  it("explains unconfigured providers, unknown providers and upstream rate limits", async () => {
    const { accessToken } = await pair("owner");
    const nc = await call("POST", "/v1/ai/chat", { token: accessToken, body: body("openrouter") });
    expect(nc.status).toBe(409); expect(nc.body.error.code).toBe("provider_not_configured");
    expect((await call("POST", "/v1/ai/chat", { token: accessToken, body: body("nope") })).status).toBe(400);
    stubFetch(() => json({ error: { message: "quota" } }, 429));
    const rl = await call("POST", "/v1/ai/chat", { token: accessToken, body: body("gemini") });
    expect(rl.status).toBe(429); expect(rl.body.error.code).toBe("provider_rate_limited");
  });

  it("allows file uploads up to 12 MB on /v1/ai only, and validates base64", async () => {
    const { accessToken } = await pair("owner");
    stubFetch(() => json({ candidates: [{ content: { parts: [{ text: "ok" }] } }] }));
    const big = "A".repeat(300_000);                                  // > 64 KB, < 12 MB
    const ok = await call("POST", "/v1/ai/chat", { token: accessToken, body: body("gemini", [{ type: "file", mime: "image/png", name: "big.png", data: big }]) });
    expect(ok.status).toBe(200);
    const msg = await call("POST", "/v1/messages", { token: accessToken, body: { text: "x".repeat(70_000), clientId: "c-big-1" } });
    expect(msg.status).toBe(413);                                     // the rest of the API keeps the 64 KB limit
    const bad = await call("POST", "/v1/ai/chat", { token: accessToken, body: body("gemini", [{ type: "file", mime: "image/png", name: "x.png", data: "not base64!" }]) });
    expect(bad.status).toBe(400);
  });
});
