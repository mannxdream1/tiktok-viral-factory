import { Hono } from "hono";
import { z } from "zod";
import type { AppEnv } from "../env";
import {
  actorOf,
  issueTokens,
  requireAuth,
  requireBootstrap,
  requireOwner,
  requireUser,
  revokeSessionStmts,
  sessionExpired,
  type SessionRow,
} from "../lib/auth";
import { newId, normalizePairingCode, randomPairingCode, randomToken, sha256Hex } from "../lib/crypto";
import { appendEvent, eventInsert, mapEvent, nowIso, type EventRow } from "../lib/db";
import { ApiError, notFound, unauthorized } from "../lib/errors";
import { pushInBackground } from "../lib/push";
import { clientIp, hitRateLimit } from "../lib/ratelimit";
import { parseBody } from "../lib/validate";

export const PAIRING_TTL_MS = 10 * 60 * 1000;

const app = new Hono<AppEnv>();

const text = (max: number) => z.string().trim().min(1).max(max);

// ---- Admin (bootstrap secret) ----------------------------------------------
app.post("/admin/pairing-codes", async (c) => {
  await requireBootstrap(c);
  const body = await parseBody(c, z.object({ name: text(80).optional(), role: z.enum(["owner", "viewer"]).default("owner") }).strict());
  const code = randomPairingCode();
  const now = Date.now();
  const expiresAt = new Date(now + PAIRING_TTL_MS).toISOString();
  await c.env.DB.prepare("INSERT INTO pairing_codes (code_hash, role, label, created_at, expires_at) VALUES (?, ?, ?, ?, ?)")
    .bind(await sha256Hex(code), body.role, body.name ?? null, new Date(now).toISOString(), expiresAt)
    .run();
  await appendEvent(c.env.DB, {
    actor: "system",
    kind: "pairing.code_created",
    severity: "report",
    title: `Pairing code created${body.name ? ` for ${body.name}` : ""} (${body.role})`,
    data: { role: body.role, expiresAt },
  });
  return c.json({ code, expiresAt, role: body.role }, 201);
});

app.post("/admin/agent-tokens", async (c) => {
  await requireBootstrap(c);
  const body = await parseBody(c, z.object({ agentId: z.string().min(1).max(64) }).strict());
  const res = await createAgentToken(c.env.DB, body.agentId, "system");
  pushInBackground(c.env, c.executionCtx, res.event);
  return c.json(res.out, 201);
});

export async function createAgentToken(db: D1Database, agentId: string, actor: string) {
  const agent = await db.prepare("SELECT id, name, team FROM agents WHERE id = ?").bind(agentId).first<{ id: string; name: string; team: string }>();
  if (!agent) throw notFound("Unknown agent.");
  const token = randomToken("mxa_");
  const id = newId();
  const now = nowIso();
  // Issuing a new token rotates the agent's credentials: older tokens are revoked.
  const res = await db.batch([
    db.prepare("UPDATE agent_tokens SET revoked_at = ? WHERE agent_id = ? AND revoked_at IS NULL").bind(now, agent.id),
    db.prepare("INSERT INTO agent_tokens (token_hash, id, agent_id, created_at) VALUES (?, ?, ?, ?)").bind(await sha256Hex(token), id, agent.id, now),
    eventInsert(db, {
      actor,
      kind: "agent.token_created",
      severity: "update",
      title: `New token for ${agent.name} (${agent.id})`,
      team: agent.team,
      refType: "agent",
      refId: agent.id,
      data: { tokenId: id },
    }),
  ]);
  const event = mapEvent(res[2]!.results[0] as EventRow);
  return { out: { token, tokenId: id, agentId: agent.id, createdAt: now }, event };
}

// ---- Pairing -------------------------------------------------------------
app.post("/auth/pair", async (c) => {
  // Brute-force limit: 5 tries per IP per 10 minutes (counted before checking the code).
  await hitRateLimit(c.env.DB, `pair:ip:${clientIp(c.req.raw)}`, 5, 600);
  const body = await parseBody(
    c,
    z
      .object({
        code: z.string().min(4).max(32),
        deviceName: text(80),
        platform: z.enum(["ios", "android", "web", "other"]),
      })
      .strict(),
  );
  const codeHash = await sha256Hex(normalizePairingCode(body.code));
  const now = nowIso();
  const sessionId = newId();
  // Consume the code atomically: only one request can flip used_at.
  const claimed = await c.env.DB.prepare(
    "UPDATE pairing_codes SET used_at = ?, used_by_session = ? WHERE code_hash = ? AND used_at IS NULL AND expires_at > ? RETURNING role, label",
  )
    .bind(now, sessionId, codeHash, now)
    .first<{ role: "owner" | "viewer"; label: string | null }>();
  if (!claimed) throw new ApiError(401, "invalid_code", "The pairing code is invalid, used or expired.");

  // There is one owner user; each viewer pairing creates a new viewer user.
  let user = claimed.role === "owner" ? await c.env.DB.prepare("SELECT id, role, name FROM users WHERE role = 'owner' LIMIT 1").first<{ id: string; role: "owner" | "viewer"; name: string }>() : null;
  const stmts: D1PreparedStatement[] = [];
  if (!user) {
    user = { id: newId(), role: claimed.role, name: claimed.role === "owner" ? "Owner" : claimed.label ?? body.deviceName };
    stmts.push(c.env.DB.prepare("INSERT INTO users (id, role, name, created_at) VALUES (?, ?, ?, ?)").bind(user.id, user.role, user.name, now));
  }
  const tokens = await issueTokens(c.env, { id: sessionId, user_id: user.id, role: user.role });
  stmts.push(
    c.env.DB.prepare(
      "INSERT INTO sessions (id, user_id, role, device_name, platform, created_at, last_used_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
    ).bind(sessionId, user.id, user.role, body.deviceName, body.platform, now, now),
    c.env.DB.prepare("INSERT INTO refresh_tokens (token_hash, session_id, created_at) VALUES (?, ?, ?)").bind(tokens.refreshHash, sessionId, now),
    eventInsert(c.env.DB, {
      actor: user.role === "owner" ? "owner" : `viewer:${user.id}`,
      kind: "login",
      severity: "urgent", // a new device paired is security-relevant: always notify
      title: `New device paired: ${body.deviceName}`,
      refType: "session",
      refId: sessionId,
      data: { platform: body.platform, role: user.role },
    }),
  );
  const res = await c.env.DB.batch(stmts);
  pushInBackground(c.env, c.executionCtx, mapEvent(res[res.length - 1]!.results[0] as EventRow));
  return c.json(
    { accessToken: tokens.accessToken, refreshToken: tokens.refreshToken, expiresIn: tokens.expiresIn, user: { id: user.id, role: user.role, name: user.name }, sessionId },
    201,
  );
});

// ---- Refresh (rotation + reuse detection) --------------------------------
app.post("/auth/refresh", async (c) => {
  await hitRateLimit(c.env.DB, `refresh:ip:${clientIp(c.req.raw)}`, 60, 600);
  const body = await parseBody(c, z.object({ refreshToken: z.string().min(10).max(200) }).strict());
  const hash = await sha256Hex(body.refreshToken);
  const rt = await c.env.DB.prepare("SELECT token_hash, session_id, used_at FROM refresh_tokens WHERE token_hash = ?")
    .bind(hash)
    .first<{ token_hash: string; session_id: string; used_at: string | null }>();
  if (!rt) throw unauthorized("Invalid refresh token.");
  const s = await c.env.DB.prepare("SELECT * FROM sessions WHERE id = ?").bind(rt.session_id).first<SessionRow>();
  if (!s || s.revoked_at) throw unauthorized("Session has ended.");

  const reuse = async () => {
    const res = await c.env.DB.batch([
      ...revokeSessionStmts(c.env.DB, s.id, "refresh_token_reuse"),
      eventInsert(c.env.DB, {
        actor: "system",
        kind: "auth.refresh_reuse",
        severity: "urgent",
        title: `Refresh token reuse detected: session on ${s.device_name} revoked`,
        refType: "session",
        refId: s.id,
      }),
    ]);
    pushInBackground(c.env, c.executionCtx, mapEvent(res[2]!.results[0] as EventRow));
    throw new ApiError(401, "token_reuse", "Refresh token was already used; the session has been revoked.");
  };
  if (rt.used_at) return reuse();
  if (sessionExpired(s)) {
    await c.env.DB.batch(revokeSessionStmts(c.env.DB, s.id, "expired"));
    throw unauthorized("Session expired.");
  }
  const now = nowIso();
  const marked = await c.env.DB.prepare("UPDATE refresh_tokens SET used_at = ? WHERE token_hash = ? AND used_at IS NULL").bind(now, hash).run();
  if (marked.meta.changes !== 1) return reuse(); // lost a race with another use of the same token
  const tokens = await issueTokens(c.env, s);
  await c.env.DB.batch([
    c.env.DB.prepare("INSERT INTO refresh_tokens (token_hash, session_id, created_at) VALUES (?, ?, ?)").bind(tokens.refreshHash, s.id, now),
    c.env.DB.prepare("UPDATE sessions SET last_used_at = ? WHERE id = ?").bind(now, s.id),
  ]);
  const user = await c.env.DB.prepare("SELECT id, role, name FROM users WHERE id = ?").bind(s.user_id).first();
  return c.json({ accessToken: tokens.accessToken, refreshToken: tokens.refreshToken, expiresIn: tokens.expiresIn, user });
});

// ---- Logout / sessions ---------------------------------------------------
app.post("/auth/logout", requireAuth, async (c) => {
  const p = requireUser(c);
  await c.env.DB.batch([
    ...revokeSessionStmts(c.env.DB, p.sessionId, "logout"),
    eventInsert(c.env.DB, { actor: actorOf(p), kind: "logout", severity: "report", title: "Signed out", refType: "session", refId: p.sessionId }),
  ]);
  return c.json({ ok: true });
});

app.get("/sessions", requireAuth, async (c) => {
  const p = requireOwner(c);
  const rows = await c.env.DB.prepare(
    "SELECT * FROM sessions WHERE revoked_at IS NULL ORDER BY last_used_at DESC LIMIT 200",
  ).all<SessionRow>();
  const sessions = rows.results
    .filter((s) => !sessionExpired(s))
    .map((s) => ({
      id: s.id,
      userId: s.user_id,
      role: s.role,
      deviceName: s.device_name,
      platform: s.platform,
      createdAt: s.created_at,
      lastUsedAt: s.last_used_at,
      current: s.id === p.sessionId,
    }));
  return c.json({ sessions });
});

app.delete("/sessions/:id", requireAuth, async (c) => {
  const p = requireOwner(c);
  const id = c.req.param("id");
  const s = await c.env.DB.prepare("SELECT * FROM sessions WHERE id = ?").bind(id).first<SessionRow>();
  if (!s) throw notFound("Session not found.");
  if (!s.revoked_at) {
    await c.env.DB.batch([
      ...revokeSessionStmts(c.env.DB, s.id, "remote_logout"),
      eventInsert(c.env.DB, {
        actor: actorOf(p),
        kind: "session.revoked",
        severity: "update",
        title: `Signed out ${s.device_name} remotely`,
        refType: "session",
        refId: s.id,
      }),
    ]);
  }
  return c.json({ ok: true });
});

export default app;
