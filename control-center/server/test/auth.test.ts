import { describe, expect, it } from "vitest";
import { ADMIN, agentToken, call, env, freshIp, pair, pairingCode, stubPush } from "./helpers";

describe("health and basics", () => {
  it("health is public and has security headers", async () => {
    const r = await call("GET", "/v1/health");
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ ok: true, version: "1.0.0" });
    expect(r.headers.get("x-content-type-options")).toBe("nosniff");
    expect(r.headers.get("x-frame-options")).toBe("DENY");
    expect(r.headers.get("content-security-policy")).toContain("default-src 'none'");
  });

  it("unknown routes and errors use the error envelope with security headers", async () => {
    const r = await call("GET", "/nope");
    expect(r.status).toBe(404);
    expect(r.body.error.code).toBe("not_found");
    expect(r.headers.get("strict-transport-security")).toBeTruthy();
    const u = await call("GET", "/v1/sync");
    expect(u.status).toBe(401);
    expect(u.body.error.code).toBe("unauthorized");
  });

  it("rejects oversized bodies, bad JSON and invalid input with clear errors", async () => {
    const big = await call("POST", "/v1/auth/pair", { rawBody: JSON.stringify({ code: "x".repeat(70_000) }), ip: freshIp() });
    expect(big.status).toBe(413);
    const bad = await call("POST", "/v1/auth/pair", { rawBody: "{not json", ip: freshIp() });
    expect(bad.status).toBe(400);
    const invalid = await call("POST", "/v1/auth/pair", { body: { code: "ABCDEFGH" }, ip: freshIp() });
    expect(invalid.status).toBe(400);
    expect(invalid.body.error.message).toMatch(/deviceName/);
  });

  it("CORS allows configured origins only", async () => {
    const ok = await call("OPTIONS", "/v1/health", {
      headers: { Origin: "http://localhost:8081", "Access-Control-Request-Method": "POST" },
    });
    expect(ok.headers.get("access-control-allow-origin")).toBe("http://localhost:8081");
    const evil = await call("GET", "/v1/health", { headers: { Origin: "https://evil.example" } });
    expect(evil.headers.get("access-control-allow-origin")).toBeNull();
  });
});

describe("pairing", () => {
  it("admin endpoint requires the bootstrap secret", async () => {
    const r = await call("POST", "/v1/admin/pairing-codes", { token: "wrong-secret-wrong-secret-wrong", body: {}, ip: freshIp() });
    expect(r.status).toBe(401);
    const none = await call("POST", "/v1/admin/pairing-codes", { body: {}, ip: freshIp() });
    expect(none.status).toBe(401);
  });

  it("pairs a device once with an 8-char code, storing only hashes", async () => {
    stubPush();
    const code = await pairingCode();
    expect(code).toMatch(/^[A-Z2-9]{8}$/);
    const ip = freshIp();
    const r = await call("POST", "/v1/auth/pair", { body: { code: code.toLowerCase(), deviceName: "My iPhone", platform: "ios" }, ip });
    expect(r.status).toBe(201);
    expect(r.body.user.role).toBe("owner");
    expect(r.body.refreshToken).toBeTruthy();
    expect(r.body.accessToken.split(".")).toHaveLength(3);
    const again = await call("POST", "/v1/auth/pair", { body: { code, deviceName: "Other", platform: "ios" }, ip });
    expect(again.status).toBe(401);
    // Nothing stored in clear.
    const pc = await env.DB.prepare("SELECT * FROM pairing_codes").all();
    expect(JSON.stringify(pc.results)).not.toContain(code);
    const rt = await env.DB.prepare("SELECT * FROM refresh_tokens").all();
    expect(JSON.stringify(rt.results)).not.toContain(r.body.refreshToken);
    // A login event is written.
    const ev = await env.DB.prepare("SELECT kind FROM events WHERE kind = 'login'").all();
    expect(ev.results).toHaveLength(1);
  });

  it("expired codes are rejected", async () => {
    const code = await pairingCode();
    await env.DB.prepare("UPDATE pairing_codes SET expires_at = ?").bind(new Date(Date.now() - 1000).toISOString()).run();
    const r = await call("POST", "/v1/auth/pair", { body: { code, deviceName: "x", platform: "ios" }, ip: freshIp() });
    expect(r.status).toBe(401);
    expect(r.body.error.code).toBe("invalid_code");
  });

  it("limits brute force to 5 tries per IP per 10 minutes", async () => {
    const ip = freshIp();
    for (let i = 0; i < 5; i++) {
      const r = await call("POST", "/v1/auth/pair", { body: { code: "WRONG" + i + "XX", deviceName: "x", platform: "ios" }, ip });
      expect(r.status).toBe(401);
    }
    const code = await pairingCode();
    const blocked = await call("POST", "/v1/auth/pair", { body: { code, deviceName: "x", platform: "ios" }, ip });
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe("rate_limited");
    // Another IP is unaffected.
    const other = await call("POST", "/v1/auth/pair", { body: { code, deviceName: "x", platform: "ios" }, ip: freshIp() });
    expect(other.status).toBe(201);
  });
});

describe("tokens and sessions", () => {
  it("refresh rotates; reusing an old token revokes the whole session", async () => {
    const { calls } = stubPush();
    const s = await pair();
    await call("POST", "/v1/push/register", { token: s.accessToken, body: { expoPushToken: "ExponentPushToken[abc]", platform: "ios" } });
    const r1 = await call("POST", "/v1/auth/refresh", { body: { refreshToken: s.refreshToken } });
    expect(r1.status).toBe(200);
    expect(r1.body.refreshToken).not.toBe(s.refreshToken);
    const sync = await call("GET", "/v1/sync", { token: r1.body.accessToken });
    expect(sync.status).toBe(200);

    const reuse = await call("POST", "/v1/auth/refresh", { body: { refreshToken: s.refreshToken } });
    expect(reuse.status).toBe(401);
    expect(reuse.body.error.code).toBe("token_reuse");
    // The new token and the access token are dead too.
    expect((await call("POST", "/v1/auth/refresh", { body: { refreshToken: r1.body.refreshToken } })).status).toBe(401);
    expect((await call("GET", "/v1/sync", { token: r1.body.accessToken })).status).toBe(401);
    const ev = await env.DB.prepare("SELECT severity FROM events WHERE kind = 'auth.refresh_reuse'").all();
    expect(ev.results).toEqual([{ severity: "urgent" }]);
    // Revoking the session removed its push token before the reuse alert could be sent to it.
    expect(calls.flat().some((m) => /reuse/i.test(m.title))).toBe(false);
  });

  it("forged or tampered JWTs are rejected", async () => {
    const s = await pair();
    const [h, p] = s.accessToken.split(".");
    const claims = JSON.parse(atob(p!.replace(/-/g, "+").replace(/_/g, "/")));
    claims.role = "owner";
    claims.sub = "someone";
    const forgedPayload = btoa(JSON.stringify(claims)).replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
    const forged = `${h}.${forgedPayload}.${s.accessToken.split(".")[2]}`;
    expect((await call("GET", "/v1/sync", { token: forged })).status).toBe(401);
    const none = `${btoa('{"alg":"none"}').replace(/=+$/, "")}.${p}.`;
    expect((await call("GET", "/v1/sync", { token: none })).status).toBe(401);
  });

  it("sessions expire after 30 days without use", async () => {
    const s = await pair();
    await env.DB.prepare("UPDATE sessions SET last_used_at = ?").bind(new Date(Date.now() - 31 * 86400_000).toISOString()).run();
    expect((await call("GET", "/v1/sync", { token: s.accessToken })).status).toBe(401);
    expect((await call("POST", "/v1/auth/refresh", { body: { refreshToken: s.refreshToken } })).status).toBe(401);
  });

  it("logout revokes the current session", async () => {
    const s = await pair();
    const r = await call("POST", "/v1/auth/logout", { token: s.accessToken });
    expect(r.status).toBe(200);
    expect((await call("GET", "/v1/sync", { token: s.accessToken })).status).toBe(401);
    expect((await call("POST", "/v1/auth/refresh", { body: { refreshToken: s.refreshToken } })).status).toBe(401);
    const ev = await env.DB.prepare("SELECT kind FROM events WHERE kind = 'logout'").all();
    expect(ev.results).toHaveLength(1);
  });

  it("owner lists sessions and logs out another device remotely; viewer cannot", async () => {
    stubPush();
    const a = await pair("owner", "Phone A");
    const b = await pair("owner", "Phone B");
    const viewer = await pair("viewer", "Partner phone");
    const list = await call("GET", "/v1/sessions", { token: a.accessToken });
    expect(list.status).toBe(200);
    expect(list.body.sessions).toHaveLength(3);
    expect(list.body.sessions.find((x: any) => x.id === a.sessionId).current).toBe(true);
    expect(JSON.stringify(list.body)).not.toMatch(/hash|refresh/i);

    expect((await call("GET", "/v1/sessions", { token: viewer.accessToken })).status).toBe(403);
    expect((await call("DELETE", `/v1/sessions/${a.sessionId}`, { token: viewer.accessToken })).status).toBe(403);

    const del = await call("DELETE", `/v1/sessions/${b.sessionId}`, { token: a.accessToken });
    expect(del.status).toBe(200);
    expect((await call("GET", "/v1/sync", { token: b.accessToken })).status).toBe(401);
    expect((await call("GET", "/v1/sync", { token: a.accessToken })).status).toBe(200);
    expect((await call("DELETE", "/v1/sessions/NOPE", { token: a.accessToken })).status).toBe(404);
    const ev = await env.DB.prepare("SELECT kind FROM events WHERE kind = 'session.revoked'").all();
    expect(ev.results).toHaveLength(1);
  });

  it("agents can't read sessions or log out", async () => {
    const t = await agentToken("ops-commander");
    expect((await call("GET", "/v1/sessions", { token: t })).status).toBe(403);
    expect((await call("POST", "/v1/auth/logout", { token: t })).status).toBe(403);
  });

  it("agent tokens: shown once, hash stored, new token rotates the old one, owner-only endpoint", async () => {
    const owner = await pair();
    const viewer = await pair("viewer");
    const r = await call("POST", "/v1/agents/ops-commander/tokens", { token: owner.accessToken });
    expect(r.status).toBe(201);
    expect(r.body.token).toMatch(/^mxa_/);
    const stored = await env.DB.prepare("SELECT * FROM agent_tokens").all();
    expect(JSON.stringify(stored.results)).not.toContain(r.body.token);
    expect((await call("GET", "/v1/control", { token: r.body.token })).status).toBe(200);
    const r2 = await call("POST", "/v1/agents/ops-commander/tokens", { token: owner.accessToken });
    expect((await call("GET", "/v1/control", { token: r.body.token })).status).toBe(401);
    expect((await call("GET", "/v1/control", { token: r2.body.token })).status).toBe(200);
    expect((await call("POST", "/v1/agents/ops-commander/tokens", { token: viewer.accessToken })).status).toBe(403);
    expect((await call("POST", "/v1/agents/ops-commander/tokens", { token: r2.body.token })).status).toBe(403);
    expect((await call("POST", "/v1/agents/no-such-agent/tokens", { token: owner.accessToken })).status).toBe(404);
    const viaAdmin = await call("POST", "/v1/admin/agent-tokens", { token: ADMIN, body: { agentId: "docs-writer" } });
    expect(viaAdmin.status).toBe(201);
    const ev = await env.DB.prepare("SELECT data FROM events WHERE kind = 'agent.token_created'").all<{ data: string }>();
    expect(ev.results).toHaveLength(3);
    expect(ev.results.map((e) => e.data).join()).not.toContain("mxa_");
  });
});
