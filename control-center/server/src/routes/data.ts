import { Hono } from "hono";
import { z } from "zod";
import type { AppEnv } from "../env";
import { actorOf, principal, requireAgent, requireAuth, requireOwner, requireUser } from "../lib/auth";
import { newId } from "../lib/crypto";
import {
  appendEvent,
  EVENT_COLS,
  eventInsert,
  getControl,
  getEventsAfter,
  mapAgent,
  mapApproval,
  mapEvent,
  mapMessage,
  nowIso,
  type AgentRow,
  type ApprovalRow,
  type EventRow,
  type MessageRow,
} from "../lib/db";
import { expirePending } from "../lib/approvals";
import { badRequest, conflict, forbidden, locked, notFound } from "../lib/errors";
import { createAgentToken } from "./auth";
import { pushInBackground } from "../lib/push";
import { clientIdSchema, intParam, jsonObject, parseBody } from "../lib/validate";

const app = new Hono<AppEnv>();
app.use("*", requireAuth);

const text = (max: number) => z.string().trim().min(1).max(max);
const teamSchema = z.enum(["studio", "tech", "core"]);
const severitySchema = z.enum(["urgent", "update", "report"]);

// ---- Sync ------------------------------------------------------------------
app.get("/sync", async (c) => {
  requireUser(c);
  const since = intParam(c.req.query("since"), 0, 0, Number.MAX_SAFE_INTEGER, "since");
  const limit = intParam(c.req.query("limit"), 200, 1, 500, "limit");
  await expirePending(c.env, c.executionCtx);
  const events = await getEventsAfter(c.env.DB, since, limit);
  const cursor = events.length ? events[events.length - 1]!.seq : since;
  const hasMore = events.length === limit;
  // Approvals and messages are bounded by the same seq window, so the next sync picks up the rest.
  const [approvals, messages, agents, control] = await Promise.all([
    c.env.DB.prepare("SELECT * FROM approvals WHERE updated_seq > ? AND updated_seq <= ? ORDER BY updated_seq ASC")
      .bind(since, cursor)
      .all<ApprovalRow>(),
    c.env.DB.prepare("SELECT * FROM messages WHERE seq > ? AND seq <= ? ORDER BY seq ASC").bind(since, cursor).all<MessageRow>(),
    c.env.DB.prepare("SELECT * FROM agents ORDER BY team, id").all<AgentRow>(),
    getControl(c.env.DB),
  ]);
  return c.json({
    events,
    approvals: approvals.results.map(mapApproval),
    messages: messages.results.map(mapMessage),
    agents: agents.results.map(mapAgent),
    control,
    cursor,
    hasMore,
  });
});

// ---- Events ----------------------------------------------------------------
app.get("/events", async (c) => {
  requireUser(c);
  const q = c.req.query("q");
  const kind = c.req.query("kind");
  const severity = c.req.query("severity");
  const team = c.req.query("team");
  const before = c.req.query("before");
  const limit = intParam(c.req.query("limit"), 50, 1, 200, "limit");
  const where: string[] = [];
  const binds: unknown[] = [];
  if (q !== undefined && q !== "") {
    if (q.length > 200) throw badRequest("q: at most 200 characters");
    const like = `%${q.replace(/[\\%_]/g, (m) => "\\" + m)}%`;
    where.push("(title LIKE ? ESCAPE '\\' OR body LIKE ? ESCAPE '\\')");
    binds.push(like, like);
  }
  if (kind) {
    if (!/^[a-z][a-z0-9_.-]{0,63}$/.test(kind)) throw badRequest("kind: invalid");
    where.push("kind = ?");
    binds.push(kind);
  }
  if (severity) {
    if (!severitySchema.safeParse(severity).success) throw badRequest("severity: must be urgent, update or report");
    where.push("severity = ?");
    binds.push(severity);
  }
  if (team) {
    if (!teamSchema.safeParse(team).success) throw badRequest("team: must be studio, tech or core");
    where.push("team = ?");
    binds.push(team);
  }
  if (before !== undefined && before !== "") {
    where.push("seq < ?");
    binds.push(intParam(before, 0, 0, Number.MAX_SAFE_INTEGER, "before"));
  }
  const sql = `SELECT ${EVENT_COLS} FROM events ${where.length ? "WHERE " + where.join(" AND ") : ""} ORDER BY seq DESC LIMIT ?`;
  const rows = await c.env.DB.prepare(sql)
    .bind(...binds, limit)
    .all<EventRow>();
  const events = rows.results.map(mapEvent);
  return c.json({ events, nextBefore: events.length === limit ? events[events.length - 1]!.seq : null });
});

// Agent kinds may not impersonate audit/system events.
const RESERVED_KIND = /^(approval\.|control\.|agent\.|auth\.|session\.|pairing\.|push\.|login$|logout$|export$)/;

app.post("/events", async (c) => {
  const p = requireAgent(c, "events:write");
  const body = await parseBody(
    c,
    z
      .object({
        kind: z
          .string()
          .regex(/^[a-z][a-z0-9_.-]{0,63}$/, "lowercase letters, digits, . _ - (max 64)")
          .refine((k) => !RESERVED_KIND.test(k), { message: "this kind is reserved for the server" }),
        severity: severitySchema,
        title: text(200),
        body: z.string().max(4000).optional(),
        refType: z.enum(["approval", "message", "agent", "session"]).optional(),
        refId: z.string().max(64).optional(),
        data: jsonObject().optional(),
        clientId: clientIdSchema.optional(),
      })
      .strict(),
  );
  const actor = actorOf(p);
  if (body.clientId) {
    const existing = await c.env.DB.prepare(`SELECT ${EVENT_COLS} FROM events WHERE actor = ? AND client_id = ?`)
      .bind(actor, body.clientId)
      .first<EventRow>();
    if (existing) return c.json({ event: mapEvent(existing) }, 200);
  }
  const ev = { actor, kind: body.kind, severity: body.severity, title: body.title, body: body.body, team: p.team, refType: body.refType, refId: body.refId, data: body.data, clientId: body.clientId };
  let event;
  if (body.kind === "message") {
    // An agent reply in the owner <-> system conversation: also stored as a Message.
    const msgId = newId();
    const now = nowIso();
    const res = await c.env.DB.batch([
      eventInsert(c.env.DB, { ...ev, refType: "message", refId: msgId }, { ts: now }),
      c.env.DB.prepare("INSERT INTO messages (id, seq, ts, from_actor, text, client_id, team) VALUES (?, last_insert_rowid(), ?, ?, ?, ?, ?)").bind(
        msgId,
        now,
        actor,
        body.body ?? body.title,
        body.clientId ?? null,
        p.team,
      ),
    ]);
    event = mapEvent(res[0]!.results[0] as EventRow);
  } else {
    event = await appendEvent(c.env.DB, ev);
  }
  pushInBackground(c.env, c.executionCtx, event);
  return c.json({ event }, 201);
});

// ---- Messages --------------------------------------------------------------
app.post("/messages", async (c) => {
  const p = requireOwner(c);
  const body = await parseBody(c, z.object({ text: text(4000), clientId: clientIdSchema, team: teamSchema.optional() }).strict());
  const existing = await c.env.DB.prepare("SELECT * FROM messages WHERE from_actor = 'owner' AND client_id = ?").bind(body.clientId).first<MessageRow>();
  if (existing) {
    if (existing.text !== body.text) throw conflict("clientId was already used for a different message.", "idempotency_conflict");
    return c.json({ message: mapMessage(existing) }, 200);
  }
  const id = newId();
  const now = nowIso();
  const res = await c.env.DB.batch([
    c.env.DB.prepare("INSERT OR IGNORE INTO messages (id, ts, from_actor, text, client_id, team) VALUES (?, ?, 'owner', ?, ?, ?)").bind(
      id,
      now,
      body.text,
      body.clientId,
      body.team ?? null,
    ),
    eventInsert(
      c.env.DB,
      { actor: actorOf(p), kind: "message", severity: "report", title: body.text.slice(0, 120), body: body.text, team: body.team, refType: "message", refId: id },
      { onlyIfPreviousChanged: true, ts: now },
    ),
    c.env.DB.prepare("UPDATE messages SET seq = last_insert_rowid() WHERE id = ? AND changes() = 1").bind(id),
  ]);
  if (res[0]!.meta.changes !== 1) {
    const again = await c.env.DB.prepare("SELECT * FROM messages WHERE from_actor = 'owner' AND client_id = ?").bind(body.clientId).first<MessageRow>();
    return c.json({ message: mapMessage(again!) }, 200);
  }
  const msg = await c.env.DB.prepare("SELECT * FROM messages WHERE id = ?").bind(id).first<MessageRow>();
  return c.json({ message: mapMessage(msg!) }, 201);
});

app.get("/messages", async (c) => {
  const p = principal(c);
  if (p.kind === "agent") requireAgent(c, "messages:read");
  const since = c.req.query("since");
  const limit = intParam(c.req.query("limit"), 200, 1, 500, "limit");
  if (since !== undefined && Number.isNaN(Date.parse(since))) throw badRequest("since: must be an ISO-8601 time");
  const sinceIso = since ? new Date(since).toISOString() : "";
  const rows = await c.env.DB.prepare("SELECT * FROM messages WHERE ts > ? ORDER BY ts ASC, id ASC LIMIT ?").bind(sinceIso, limit).all<MessageRow>();
  return c.json({ messages: rows.results.map(mapMessage) });
});

app.post("/messages/ack", async (c) => {
  requireAgent(c, "messages:read");
  const body = await parseBody(c, z.object({ ids: z.array(z.string().min(1).max(64)).min(1).max(200) }).strict());
  const now = nowIso();
  const placeholders = body.ids.map(() => "?").join(",");
  const res = await c.env.DB.prepare(
    `UPDATE messages SET read_by_agents_at = ? WHERE id IN (${placeholders}) AND from_actor = 'owner' AND read_by_agents_at IS NULL`,
  )
    .bind(now, ...body.ids)
    .run();
  return c.json({ ok: true, acknowledged: res.meta.changes });
});

// ---- Approvals -------------------------------------------------------------
const approvalRequestSchema = z
  .object({
    title: text(200),
    action: z.string().regex(/^[a-z][a-z0-9_]*(\.[a-z0-9_]+)*$/, "e.g. github.open_pr").max(64),
    why: text(2000),
    expectedResult: text(2000),
    risks: text(2000),
    risk: z.enum(["low", "medium", "high"]),
    reversible: z.boolean(),
    rollback: z.string().trim().max(2000).optional(),
    payload: jsonObject().optional(),
    expiresInHours: z.number().int().min(1).max(24 * 14).optional(),
    clientId: clientIdSchema.optional(),
  })
  .strict();

app.post("/approvals", async (c) => {
  const p = requireAgent(c, "approvals:request");
  const body = await parseBody(c, approvalRequestSchema);
  if (body.clientId) {
    const ex = await c.env.DB.prepare("SELECT * FROM approvals WHERE requested_by = ? AND client_id = ?").bind(p.agentId, body.clientId).first<ApprovalRow>();
    if (ex) return c.json({ approval: mapApproval(ex) }, 200);
  }
  const id = newId();
  const now = nowIso();
  const expiresAt = new Date(Date.now() + (body.expiresInHours ?? 72) * 3600_000).toISOString();
  const agent = await c.env.DB.prepare("SELECT name FROM agents WHERE id = ?").bind(p.agentId).first<{ name: string }>();
  const res = await c.env.DB.batch([
    c.env.DB.prepare(
      `INSERT INTO approvals (id, created_at, updated_at, requested_by, title, action, why, expected_result, risks, risk, reversible, rollback, payload, status, expires_at, client_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)`,
    ).bind(
      id,
      now,
      now,
      p.agentId,
      body.title,
      body.action,
      body.why,
      body.expectedResult,
      body.risks,
      body.risk,
      body.reversible ? 1 : 0,
      body.rollback ?? null,
      body.payload ? JSON.stringify(body.payload) : null,
      expiresAt,
      body.clientId ?? null,
    ),
    eventInsert(
      c.env.DB,
      {
        actor: actorOf(p),
        kind: "approval.requested",
        severity: "urgent",
        title: `${agent?.name ?? p.agentId} asks: ${body.title}`,
        body: body.why.slice(0, 500),
        team: p.team,
        refType: "approval",
        refId: id,
        data: { action: body.action, risk: body.risk, reversible: body.reversible },
      },
      { ts: now },
    ),
    c.env.DB.prepare("UPDATE approvals SET updated_seq = last_insert_rowid() WHERE id = ?").bind(id),
  ]);
  pushInBackground(c.env, c.executionCtx, mapEvent(res[1]!.results[0] as EventRow));
  const row = await c.env.DB.prepare("SELECT * FROM approvals WHERE id = ?").bind(id).first<ApprovalRow>();
  return c.json({ approval: mapApproval(row!) }, 201);
});

const statusSchema = z.enum(["pending", "approved", "rejected", "revision_requested", "cancelled", "executed", "failed", "expired"]);

app.get("/approvals", async (c) => {
  const p = principal(c);
  if (p.kind === "agent") requireAgent(c, "approvals:read_own");
  else requireUser(c);
  const status = c.req.query("status");
  const limit = intParam(c.req.query("limit"), 100, 1, 500, "limit");
  if (status && !statusSchema.safeParse(status).success) throw badRequest("status: invalid");
  await expirePending(c.env, c.executionCtx);
  const where: string[] = [];
  const binds: unknown[] = [];
  if (status) {
    where.push("status = ?");
    binds.push(status);
  }
  if (p.kind === "agent") {
    where.push("requested_by = ?");
    binds.push(p.agentId);
  }
  const rows = await c.env.DB.prepare(`SELECT * FROM approvals ${where.length ? "WHERE " + where.join(" AND ") : ""} ORDER BY created_at DESC LIMIT ?`)
    .bind(...binds, limit)
    .all<ApprovalRow>();
  return c.json({ approvals: rows.results.map(mapApproval) });
});

async function loadApprovalFor(c: Parameters<typeof principal>[0], id: string): Promise<ApprovalRow> {
  const p = principal(c);
  const row = await c.env.DB.prepare("SELECT * FROM approvals WHERE id = ?").bind(id).first<ApprovalRow>();
  // Agents only see their own approvals; others look like "not found".
  if (!row || (p.kind === "agent" && row.requested_by !== p.agentId)) {
    throw notFound("Approval not found.");
  }
  return row;
}

app.get("/approvals/:id", async (c) => {
  const p = principal(c);
  if (p.kind === "agent") requireAgent(c, "approvals:read_own");
  else requireUser(c);
  await expirePending(c.env, c.executionCtx);
  const row = await loadApprovalFor(c, c.req.param("id"));
  return c.json({ approval: mapApproval(row) });
});

const DECISION_STATUS = { approve: "approved", reject: "rejected", request_revision: "revision_requested", cancel: "cancelled" } as const;

app.post("/approvals/:id/decision", async (c) => {
  const p = requireOwner(c);
  const id = c.req.param("id");
  const body = await parseBody(
    c,
    z
      .object({
        decision: z.enum(["approve", "reject", "request_revision", "cancel"]),
        note: z.string().trim().max(2000).optional(),
        confirmHighRisk: z.boolean().optional(),
        clientId: clientIdSchema,
      })
      .strict(),
  );
  // Idempotency: a repeated clientId returns the current state without deciding again.
  const prior = await c.env.DB.prepare("SELECT approval_id, decision FROM decision_requests WHERE client_id = ?")
    .bind(body.clientId)
    .first<{ approval_id: string; decision: string }>();
  if (prior) {
    if (prior.approval_id !== id || prior.decision !== body.decision) {
      throw conflict("clientId was already used for a different decision.", "idempotency_conflict");
    }
    const row = await loadApprovalFor(c, id);
    return c.json({ approval: mapApproval(row), replayed: true });
  }
  await expirePending(c.env, c.executionCtx);
  const row = await loadApprovalFor(c, id);
  const allowedFrom = body.decision === "cancel" ? ["pending", "approved"] : ["pending"];
  if (!allowedFrom.includes(row.status)) {
    throw conflict(`Cannot ${body.decision.replace("_", " ")} an approval that is ${row.status}.`, "invalid_state");
  }
  if (body.decision === "approve" && row.risk === "high" && body.confirmHighRisk !== true) {
    throw badRequest("High-risk approvals need confirmHighRisk: true.", "confirm_high_risk_required");
  }
  const now = nowIso();
  const decision: Record<string, unknown> = { decision: body.decision, by: "owner", at: now };
  if (body.note) decision.note = body.note;
  if (body.decision === "approve" && row.risk === "high") decision.confirmedHighRisk = true;
  const newStatus = DECISION_STATUS[body.decision];
  let res: D1Result[];
  try {
    res = await c.env.DB.batch([
      c.env.DB.prepare("INSERT INTO decision_requests (client_id, approval_id, decision, created_at) VALUES (?, ?, ?, ?)").bind(body.clientId, id, body.decision, now),
      c.env.DB.prepare("UPDATE approvals SET status = ?, decision = ?, updated_at = ? WHERE id = ? AND status = ?").bind(
        newStatus,
        JSON.stringify(decision),
        now,
        id,
        row.status,
      ),
      eventInsert(
        c.env.DB,
        {
          actor: actorOf(p),
          kind: "approval.decided",
          severity: "update",
          title: `${body.decision === "approve" ? "Approved" : body.decision === "reject" ? "Rejected" : body.decision === "cancel" ? "Cancelled" : "Revision requested"}: ${row.title}`,
          body: body.note,
          refType: "approval",
          refId: id,
          data: { decision: body.decision, risk: row.risk, requestedBy: row.requested_by, ...(decision.confirmedHighRisk ? { confirmedHighRisk: true } : {}) },
        },
        { onlyIfPreviousChanged: true, ts: now },
      ),
      c.env.DB.prepare("UPDATE approvals SET updated_seq = last_insert_rowid() WHERE id = ? AND changes() = 1").bind(id),
    ]);
  } catch (err) {
    if (String(err).includes("UNIQUE")) {
      // Concurrent duplicate with the same clientId.
      const cur = await loadApprovalFor(c, id);
      return c.json({ approval: mapApproval(cur), replayed: true });
    }
    throw err;
  }
  if (res[1]!.meta.changes !== 1) {
    await c.env.DB.prepare("DELETE FROM decision_requests WHERE client_id = ?").bind(body.clientId).run();
    throw conflict("The approval changed while deciding; reload and try again.", "invalid_state");
  }
  pushInBackground(c.env, c.executionCtx, mapEvent(res[2]!.results[0] as EventRow));
  const updated = await loadApprovalFor(c, id);
  return c.json({ approval: mapApproval(updated) });
});

app.post("/approvals/:id/execution", async (c) => {
  const p = principal(c);
  if (p.kind !== "agent") throw forbidden("Only the requesting agent reports execution.");
  const id = c.req.param("id");
  const body = await parseBody(
    c,
    z
      .object({
        ok: z.boolean(),
        summary: text(2000),
        artifacts: z
          .array(z.object({ name: text(200), url: z.string().url().max(2000).regex(/^https?:\/\//, "http(s) only") }).strict())
          .max(20)
          .optional(),
      })
      .strict(),
  );
  await expirePending(c.env, c.executionCtx);
  const row = await loadApprovalFor(c, id); // 404 for other agents' approvals
  if (row.status !== "approved") throw conflict(`Execution is only allowed for approved requests (status is ${row.status}).`, "invalid_state");
  // Paused is already enforced for agent writes by requireAuth (423); re-check to close the race.
  if ((await getControl(c.env.DB)).paused) throw locked();
  const now = nowIso();
  const execution: Record<string, unknown> = { at: now, ok: body.ok, summary: body.summary };
  if (body.artifacts) execution.artifacts = body.artifacts;
  const res = await c.env.DB.batch([
    c.env.DB.prepare("UPDATE approvals SET status = ?, execution = ?, updated_at = ? WHERE id = ? AND status = 'approved'").bind(
      body.ok ? "executed" : "failed",
      JSON.stringify(execution),
      now,
      id,
    ),
    eventInsert(
      c.env.DB,
      {
        actor: actorOf(p),
        kind: "approval.executed",
        severity: body.ok ? "update" : "urgent",
        title: `${body.ok ? "Done" : "Failed"}: ${row.title}`,
        body: body.summary,
        team: p.team,
        refType: "approval",
        refId: id,
        data: { ok: body.ok, artifacts: body.artifacts?.length ?? 0 },
      },
      { onlyIfPreviousChanged: true, ts: now },
    ),
    c.env.DB.prepare("UPDATE approvals SET updated_seq = last_insert_rowid() WHERE id = ? AND changes() = 1").bind(id),
  ]);
  if (res[0]!.meta.changes !== 1) throw conflict("The approval changed; it is no longer approved.", "invalid_state");
  pushInBackground(c.env, c.executionCtx, mapEvent(res[1]!.results[0] as EventRow));
  const updated = await loadApprovalFor(c, id);
  return c.json({ approval: mapApproval(updated) });
});

// ---- Agents ----------------------------------------------------------------
app.get("/agents", async (c) => {
  requireUser(c);
  const rows = await c.env.DB.prepare("SELECT * FROM agents ORDER BY team, id").all<AgentRow>();
  return c.json({ agents: rows.results.map(mapAgent) });
});

app.patch("/agents/:id", async (c) => {
  const p = requireOwner(c);
  const id = c.req.param("id");
  const body = await parseBody(c, z.object({ enabled: z.boolean() }).strict());
  const agent = await c.env.DB.prepare("SELECT * FROM agents WHERE id = ?").bind(id).first<AgentRow>();
  if (!agent) throw notFound("Agent not found.");
  if ((agent.enabled === 1) !== body.enabled) {
    const now = nowIso();
    const res = await c.env.DB.batch([
      c.env.DB.prepare("UPDATE agents SET enabled = ?, updated_at = ? WHERE id = ?").bind(body.enabled ? 1 : 0, now, id),
      eventInsert(c.env.DB, {
        actor: actorOf(p),
        kind: body.enabled ? "agent.enabled" : "agent.disabled",
        severity: "update",
        title: `${agent.name} (${agent.id}) ${body.enabled ? "enabled" : "disabled"}`,
        team: agent.team,
        refType: "agent",
        refId: agent.id,
      }),
    ]);
    pushInBackground(c.env, c.executionCtx, mapEvent(res[1]!.results[0] as EventRow));
  }
  const updated = await c.env.DB.prepare("SELECT * FROM agents WHERE id = ?").bind(id).first<AgentRow>();
  return c.json({ agent: mapAgent(updated!) });
});

app.post("/agents/:id/tokens", async (c) => {
  const p = requireOwner(c);
  const res = await createAgentToken(c.env.DB, c.req.param("id"), actorOf(p));
  pushInBackground(c.env, c.executionCtx, res.event);
  return c.json(res.out, 201);
});

// ---- Control (emergency stop) ---------------------------------------------
app.get("/control", async (c) => {
  const p = principal(c);
  if (p.kind === "agent") requireAgent(c, "control:read");
  return c.json(await getControl(c.env.DB));
});

app.post("/control/pause", async (c) => {
  const p = requireOwner(c);
  const body = await parseBody(c, z.object({ reason: z.string().trim().max(500).optional() }).strict());
  const now = nowIso();
  const res = await c.env.DB.batch([
    c.env.DB.prepare("UPDATE control SET paused = 1, paused_at = ?, paused_by = ?, reason = ?, updated_at = ? WHERE id = 1 AND paused = 0").bind(
      now,
      actorOf(p),
      body.reason ?? null,
      now,
    ),
    eventInsert(
      c.env.DB,
      { actor: actorOf(p), kind: "control.paused", severity: "urgent", title: "Emergency stop: all agents paused", body: body.reason, data: body.reason ? { reason: body.reason } : null },
      { onlyIfPreviousChanged: true, ts: now },
    ),
  ]);
  const row = res[1]!.results[0] as EventRow | undefined;
  if (row) pushInBackground(c.env, c.executionCtx, mapEvent(row));
  return c.json(await getControl(c.env.DB));
});

app.post("/control/resume", async (c) => {
  const p = requireOwner(c);
  const now = nowIso();
  const res = await c.env.DB.batch([
    c.env.DB.prepare("UPDATE control SET paused = 0, paused_at = NULL, paused_by = NULL, reason = NULL, updated_at = ? WHERE id = 1 AND paused = 1").bind(now),
    eventInsert(c.env.DB, { actor: actorOf(p), kind: "control.resumed", severity: "update", title: "Agents resumed" }, { onlyIfPreviousChanged: true, ts: now }),
  ]);
  const row = res[1]!.results[0] as EventRow | undefined;
  if (row) pushInBackground(c.env, c.executionCtx, mapEvent(row));
  return c.json(await getControl(c.env.DB));
});

// ---- Push registration -----------------------------------------------------
app.post("/push/register", async (c) => {
  const p = requireUser(c);
  const body = await parseBody(
    c,
    z
      .object({
        expoPushToken: z.string().max(200).regex(/^Expo(nent)?PushToken\[[A-Za-z0-9_-]+\]$/, "must be an Expo push token"),
        platform: z.enum(["ios", "android", "web", "other"]),
      })
      .strict(),
  );
  const now = nowIso();
  await c.env.DB.batch([
    c.env.DB.prepare(
      `INSERT INTO push_tokens (expo_push_token, session_id, platform, created_at, updated_at) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(expo_push_token) DO UPDATE SET session_id = excluded.session_id, platform = excluded.platform, updated_at = excluded.updated_at`,
    ).bind(body.expoPushToken, p.sessionId, body.platform, now, now),
    eventInsert(c.env.DB, {
      actor: actorOf(p),
      kind: "push.registered",
      severity: "report",
      title: "Push notifications enabled on a device",
      refType: "session",
      refId: p.sessionId,
      data: { platform: body.platform },
    }),
  ]);
  return c.json({ ok: true });
});

// ---- Export ----------------------------------------------------------------
app.get("/export", async (c) => {
  const p = requireOwner(c);
  const exportEvent = await appendEvent(c.env.DB, { actor: actorOf(p), kind: "export", severity: "report", title: "Activity history exported" });
  const [events, approvals, messages, agents, sessions, control] = await Promise.all([
    c.env.DB.prepare(`SELECT ${EVENT_COLS} FROM events ORDER BY seq ASC`).all<EventRow>(),
    c.env.DB.prepare("SELECT * FROM approvals ORDER BY created_at ASC").all<ApprovalRow>(),
    c.env.DB.prepare("SELECT * FROM messages ORDER BY ts ASC").all<MessageRow>(),
    c.env.DB.prepare("SELECT * FROM agents ORDER BY team, id").all<AgentRow>(),
    // Session metadata only: never token hashes.
    c.env.DB.prepare("SELECT id, role, device_name, platform, created_at, last_used_at, revoked_at, revoked_reason FROM sessions ORDER BY created_at ASC").all(),
    getControl(c.env.DB),
  ]);
  c.header("Content-Disposition", `attachment; filename="control-center-export-${exportEvent.ts.slice(0, 10)}.json"`);
  return c.json({
    exportedAt: exportEvent.ts,
    version: c.env.APP_VERSION ?? "1.0.0",
    events: events.results.map(mapEvent),
    approvals: approvals.results.map(mapApproval),
    messages: messages.results.map(mapMessage),
    agents: agents.results.map(mapAgent),
    sessions: sessions.results,
    control,
  });
});

export default app;
