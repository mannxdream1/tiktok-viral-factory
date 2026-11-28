import { newId } from "./crypto";

export type Severity = "urgent" | "update" | "report";
export type RefType = "approval" | "message" | "agent" | "session";

export const nowIso = () => new Date().toISOString();

export interface NewEvent {
  actor: string;
  kind: string;
  severity: Severity;
  title: string;
  body?: string | null;
  team?: string | null;
  refType?: RefType | null;
  refId?: string | null;
  data?: Record<string, unknown> | null;
  clientId?: string | null;
}

export interface EventOut {
  id: string;
  seq: number;
  ts: string;
  actor: string;
  kind: string;
  severity: Severity;
  title: string;
  body?: string;
  team?: string;
  refType?: RefType;
  refId?: string;
  data?: Record<string, unknown>;
}

export interface EventRow {
  seq: number;
  id: string;
  ts: string;
  actor: string;
  kind: string;
  severity: Severity;
  title: string;
  body: string | null;
  team: string | null;
  ref_type: string | null;
  ref_id: string | null;
  data: string | null;
}

export function mapEvent(r: EventRow): EventOut {
  const e: EventOut = { id: r.id, seq: r.seq, ts: r.ts, actor: r.actor, kind: r.kind, severity: r.severity, title: r.title };
  if (r.body != null) e.body = r.body;
  if (r.team != null) e.team = r.team;
  if (r.ref_type != null) e.refType = r.ref_type as RefType;
  if (r.ref_id != null) e.refId = r.ref_id;
  if (r.data != null) e.data = JSON.parse(r.data);
  return e;
}

const EVENT_COLS = "seq, id, ts, actor, kind, severity, title, body, team, ref_type, ref_id, data";

/**
 * Builds an INSERT for an event. With `onlyIfPreviousChanged`, the row is only
 * inserted when the previous statement in the same D1 batch changed a row
 * (`changes() = 1`), which lets a state change and its audit event commit atomically.
 */
export function eventInsert(db: D1Database, ev: NewEvent, opts: { onlyIfPreviousChanged?: boolean; ts?: string } = {}) {
  const id = newId();
  const ts = opts.ts ?? nowIso();
  const values = [
    id,
    ts,
    ev.actor,
    ev.kind,
    ev.severity,
    ev.title,
    ev.body ?? null,
    ev.team ?? null,
    ev.refType ?? null,
    ev.refId ?? null,
    ev.data ? JSON.stringify(ev.data) : null,
    ev.clientId ?? null,
  ];
  const cols = "id, ts, actor, kind, severity, title, body, team, ref_type, ref_id, data, client_id";
  const sql = opts.onlyIfPreviousChanged
    ? `INSERT INTO events (${cols}) SELECT ?,?,?,?,?,?,?,?,?,?,?,? WHERE changes() = 1 RETURNING ${EVENT_COLS}`
    : `INSERT INTO events (${cols}) VALUES (?,?,?,?,?,?,?,?,?,?,?,?) RETURNING ${EVENT_COLS}`;
  return db.prepare(sql).bind(...values);
}

export async function appendEvent(db: D1Database, ev: NewEvent): Promise<EventOut> {
  const row = await eventInsert(db, ev).first<EventRow>();
  if (!row) throw new Error("event insert failed");
  return mapEvent(row);
}

export async function getEventsAfter(db: D1Database, since: number, limit: number): Promise<EventOut[]> {
  const res = await db
    .prepare(`SELECT ${EVENT_COLS} FROM events WHERE seq > ? ORDER BY seq ASC LIMIT ?`)
    .bind(since, limit)
    .all<EventRow>();
  return res.results.map(mapEvent);
}

export { EVENT_COLS };

// ---- Approvals -------------------------------------------------------------
export interface ApprovalRow {
  id: string;
  created_at: string;
  updated_at: string;
  updated_seq: number | null;
  requested_by: string;
  title: string;
  action: string;
  why: string;
  expected_result: string;
  risks: string;
  risk: "low" | "medium" | "high";
  reversible: number;
  rollback: string | null;
  payload: string | null;
  status: string;
  decision: string | null;
  execution: string | null;
  expires_at: string | null;
}

export function mapApproval(r: ApprovalRow) {
  const a: Record<string, unknown> = {
    id: r.id,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    requestedBy: r.requested_by,
    title: r.title,
    action: r.action,
    why: r.why,
    expectedResult: r.expected_result,
    risks: r.risks,
    risk: r.risk,
    reversible: r.reversible === 1,
    status: r.status,
  };
  if (r.rollback != null) a.rollback = r.rollback;
  if (r.payload != null) a.payload = JSON.parse(r.payload);
  if (r.decision != null) a.decision = JSON.parse(r.decision);
  if (r.execution != null) a.execution = JSON.parse(r.execution);
  if (r.expires_at != null) a.expiresAt = r.expires_at;
  return a;
}

// ---- Messages --------------------------------------------------------------
export interface MessageRow {
  id: string;
  seq: number | null;
  ts: string;
  from_actor: string;
  text: string;
  client_id: string | null;
  team: string | null;
  read_by_agents_at: string | null;
}

export function mapMessage(r: MessageRow) {
  const m: Record<string, unknown> = { id: r.id, ts: r.ts, from: r.from_actor, text: r.text };
  if (r.client_id != null) m.clientId = r.client_id;
  if (r.team != null) m.team = r.team;
  if (r.read_by_agents_at != null) m.readByAgentsAt = r.read_by_agents_at;
  return m;
}

// ---- Agents / control ------------------------------------------------------
export interface AgentRow {
  id: string;
  name: string;
  team: "studio" | "tech" | "core";
  role: string;
  enabled: number;
  last_seen_at: string | null;
}

export function mapAgent(r: AgentRow) {
  const a: Record<string, unknown> = { id: r.id, name: r.name, team: r.team, role: r.role, enabled: r.enabled === 1 };
  if (r.last_seen_at != null) a.lastSeenAt = r.last_seen_at;
  return a;
}

export interface ControlRow {
  paused: number;
  paused_at: string | null;
  paused_by: string | null;
  reason: string | null;
}

export async function getControl(db: D1Database) {
  const r = await db.prepare("SELECT paused, paused_at, paused_by, reason FROM control WHERE id = 1").first<ControlRow>();
  const c: Record<string, unknown> = { paused: r?.paused === 1 };
  if (r?.paused === 1) {
    if (r.paused_at) c.pausedAt = r.paused_at;
    if (r.paused_by) c.pausedBy = r.paused_by;
    if (r.reason) c.reason = r.reason;
  }
  return c as { paused: boolean; pausedAt?: string; pausedBy?: string; reason?: string };
}
