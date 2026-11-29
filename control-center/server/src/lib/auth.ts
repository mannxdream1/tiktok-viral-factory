import type { Context, MiddlewareHandler } from "hono";
import type { AgentPrincipal, AppEnv, Env, Principal, Role, UserPrincipal } from "../env";
import { JWT_ISSUER, newId, randomToken, sha256Hex, signJwt, timingSafeEqualStr, verifyJwt } from "./crypto";
import { ApiError, forbidden, locked, unauthorized } from "./errors";
import { getControl, nowIso } from "./db";
import { clientIp, hitRateLimit } from "./ratelimit";

export const ACCESS_TTL_SEC = 15 * 60;
export const SESSION_IDLE_MS = 30 * 24 * 60 * 60 * 1000;
const TOUCH_INTERVAL_MS = 5 * 60 * 1000;

export const AGENT_SCOPES = ["events:write", "approvals:request", "approvals:read_own", "messages:read", "control:read"];
export const ROLE_SCOPES: Record<Role, string[]> = {
  owner: [
    "read",
    "messages:write",
    "approvals:decide",
    "agents:manage",
    "control:write",
    "sessions:manage",
    "push:register",
    "export",
  ],
  viewer: ["read", "push:register"],
};

export function jwtSecret(env: Env): string {
  if (!env.JWT_SECRET || env.JWT_SECRET.length < 32) {
    throw new ApiError(500, "server_misconfigured", "JWT_SECRET is missing or shorter than 32 characters.");
  }
  return env.JWT_SECRET;
}

export interface SessionRow {
  id: string;
  user_id: string;
  role: Role;
  device_name: string;
  platform: string;
  created_at: string;
  last_used_at: string;
  revoked_at: string | null;
  revoked_reason: string | null;
}

export const sessionExpired = (s: SessionRow, now = Date.now()) => now - Date.parse(s.last_used_at) > SESSION_IDLE_MS;

/** Creates the access JWT + a new refresh token (only its hash is stored). */
export async function issueTokens(env: Env, session: { id: string; user_id: string; role: Role }) {
  const now = Math.floor(Date.now() / 1000);
  const accessToken = await signJwt(
    {
      iss: JWT_ISSUER,
      sub: session.user_id,
      role: session.role,
      sid: session.id,
      scopes: ROLE_SCOPES[session.role],
      iat: now,
      exp: now + ACCESS_TTL_SEC,
      jti: newId(),
    },
    jwtSecret(env),
  );
  const refreshToken = randomToken("mxr_");
  return { accessToken, refreshToken, refreshHash: await sha256Hex(refreshToken), expiresIn: ACCESS_TTL_SEC };
}

export function revokeSessionStmts(db: D1Database, sessionId: string, reason: string) {
  return [
    db.prepare("UPDATE sessions SET revoked_at = ?, revoked_reason = ? WHERE id = ? AND revoked_at IS NULL").bind(nowIso(), reason, sessionId),
    db.prepare("DELETE FROM push_tokens WHERE session_id = ?").bind(sessionId),
  ];
}

async function authenticateUser(c: Context<AppEnv>, token: string): Promise<UserPrincipal> {
  const claims = await verifyJwt(token, jwtSecret(c.env));
  if (!claims) throw unauthorized("Invalid or expired access token.");
  const s = await c.env.DB.prepare("SELECT * FROM sessions WHERE id = ?").bind(claims.sid).first<SessionRow>();
  if (!s || s.revoked_at || s.user_id !== claims.sub) throw unauthorized("Session has ended.");
  if (sessionExpired(s)) throw unauthorized("Session expired.");
  if (Date.now() - Date.parse(s.last_used_at) > TOUCH_INTERVAL_MS) {
    await c.env.DB.prepare("UPDATE sessions SET last_used_at = ? WHERE id = ?").bind(nowIso(), s.id).run();
  }
  return { kind: "user", role: s.role, userId: s.user_id, sessionId: s.id, scopes: ROLE_SCOPES[s.role] };
}

async function authenticateAgent(c: Context<AppEnv>, token: string): Promise<AgentPrincipal> {
  const hash = await sha256Hex(token);
  const row = await c.env.DB.prepare(
    `SELECT t.id AS token_id, t.last_used_at, a.id AS agent_id, a.team, a.enabled, a.last_seen_at
       FROM agent_tokens t JOIN agents a ON a.id = t.agent_id
      WHERE t.token_hash = ? AND t.revoked_at IS NULL`,
  )
    .bind(hash)
    .first<{ token_id: string; last_used_at: string | null; agent_id: string; team: AgentPrincipal["team"]; enabled: number; last_seen_at: string | null }>();
  if (!row) throw unauthorized("Invalid agent token.");
  const stale = (t: string | null) => !t || Date.now() - Date.parse(t) > 60_000;
  if (stale(row.last_seen_at) || stale(row.last_used_at)) {
    const now = nowIso();
    await c.env.DB.batch([
      c.env.DB.prepare("UPDATE agents SET last_seen_at = ? WHERE id = ?").bind(now, row.agent_id),
      c.env.DB.prepare("UPDATE agent_tokens SET last_used_at = ? WHERE id = ?").bind(now, row.token_id),
    ]);
  }
  return {
    kind: "agent",
    agentId: row.agent_id,
    team: row.team,
    enabled: row.enabled === 1,
    tokenId: row.token_id,
    scopes: AGENT_SCOPES,
  };
}

const MUTATING = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/**
 * Authenticates the bearer token, then enforces the global agent rules
 * (disabled agent -> 403 on writes; paused -> 423 on writes except POST /v1/events)
 * and the per-principal rate limit on mutating requests.
 */
export const requireAuth: MiddlewareHandler<AppEnv> = async (c, next) => {
  const h = c.req.header("authorization") ?? "";
  const m = /^Bearer ([A-Za-z0-9._~+/=-]{10,4096})$/.exec(h);
  if (!m) throw unauthorized();
  const token = m[1]!;
  const principal: Principal = token.startsWith("mxa_") ? await authenticateAgent(c, token) : await authenticateUser(c, token);
  c.set("principal", principal);

  const method = c.req.method.toUpperCase();
  if (MUTATING.has(method)) {
    if (principal.kind === "agent") {
      if (!principal.enabled) throw new ApiError(403, "agent_disabled", "This agent is disabled.");
      const isReport = method === "POST" && c.req.path === "/v1/events";
      if (!isReport && (await getControl(c.env.DB)).paused) throw locked();
    }
    const limit = Number(c.env.RATE_LIMIT_PER_MINUTE ?? "60") || 60;
    const key = principal.kind === "agent" ? `p:agent:${principal.agentId}` : `p:user:${principal.userId}`;
    await hitRateLimit(c.env.DB, key, limit, 60);
  }
  await next();
};

export function principal(c: Context<AppEnv>): Principal {
  return c.get("principal");
}

export function requireUser(c: Context<AppEnv>, roles: Role[] = ["owner", "viewer"]): UserPrincipal {
  const p = principal(c);
  if (p.kind !== "user" || !roles.includes(p.role)) throw forbidden();
  return p;
}

export const requireOwner = (c: Context<AppEnv>) => requireUser(c, ["owner"]);

export function requireAgent(c: Context<AppEnv>, scope: string): AgentPrincipal {
  const p = principal(c);
  if (p.kind !== "agent" || !p.scopes.includes(scope)) throw forbidden();
  return p;
}

export const actorOf = (p: Principal) => (p.kind === "agent" ? `agent:${p.agentId}` : p.role === "owner" ? "owner" : `viewer:${p.userId}`);

/** Bootstrap admin auth: constant-time comparison against ADMIN_BOOTSTRAP_SECRET; failures are rate-limited per IP. */
export async function requireBootstrap(c: Context<AppEnv>): Promise<void> {
  const secret = c.env.ADMIN_BOOTSTRAP_SECRET;
  if (!secret || secret.length < 32) {
    throw new ApiError(503, "admin_disabled", "ADMIN_BOOTSTRAP_SECRET is not configured (min 32 characters).");
  }
  const ip = clientIp(c.req.raw);
  await hitRateLimit(c.env.DB, `admin:ip:${ip}`, 20, 600);
  const h = c.req.header("authorization") ?? "";
  const given = h.startsWith("Bearer ") ? h.slice(7) : "";
  if (!(await timingSafeEqualStr(given, secret))) throw unauthorized("Invalid admin secret.");
}
