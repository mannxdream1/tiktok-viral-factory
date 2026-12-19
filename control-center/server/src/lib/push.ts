import type { Env } from "../env";
import type { EventOut } from "./db";

export type WaitUntil = { waitUntil(p: Promise<unknown>): void };

export const EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send";

export interface PushMessage {
  to: string;
  title: string;
  body: string;
  data: { eventId: string; refType: string | null; refId: string | null };
  sound?: "default";
  priority?: "default" | "normal" | "high";
}

export interface PushTicket {
  status: "ok" | "error";
  id?: string;
  message?: string;
  details?: { error?: string };
}

/** Anything that can deliver push messages. Tests stub `fetch`, so the real Expo sender is exercised. */
export interface PushSender {
  send(messages: PushMessage[]): Promise<PushTicket[]>;
}

export class ExpoPushSender implements PushSender {
  constructor(private readonly accessToken?: string) {}

  async send(messages: PushMessage[]): Promise<PushTicket[]> {
    const tickets: PushTicket[] = [];
    // Expo accepts at most 100 messages per request.
    for (let i = 0; i < messages.length; i += 100) {
      const chunk = messages.slice(i, i + 100);
      const headers: Record<string, string> = { "Content-Type": "application/json", Accept: "application/json" };
      if (this.accessToken) headers.Authorization = `Bearer ${this.accessToken}`;
      const res = await fetch(EXPO_PUSH_URL, { method: "POST", headers, body: JSON.stringify(chunk) });
      if (!res.ok) {
        console.warn(`expo push failed: HTTP ${res.status}`);
        chunk.forEach(() => tickets.push({ status: "error", message: `HTTP ${res.status}` }));
        continue;
      }
      const json = (await res.json().catch(() => null)) as { data?: PushTicket[] } | null;
      const data = Array.isArray(json?.data) ? json!.data : [];
      chunk.forEach((_, j) => tickets.push(data[j] ?? { status: "error", message: "missing ticket" }));
    }
    return tickets;
  }
}

let senderFactory: (env: Env) => PushSender = (env) => new ExpoPushSender(env.EXPO_ACCESS_TOKEN);

/** Swap the sender (e.g. for a different provider). */
export function setPushSenderFactory(f: (env: Env) => PushSender) {
  senderFactory = f;
}

const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + "…" : s);

export function shouldPush(env: Env, ev: EventOut): boolean {
  return ev.severity === "urgent" || (ev.severity === "update" && env.PUSH_UPDATES === "true");
}

/** Builds the minimal payload: short title/body and ids only. Never the event's data or payloads. */
export function buildPushMessages(tokens: string[], ev: EventOut): PushMessage[] {
  const title = clip(ev.title, 80);
  const body = clip(ev.body ? ev.body.replace(/\s+/g, " ") : ev.kind, 120);
  return tokens.map((to) => ({
    to,
    title,
    body,
    data: { eventId: ev.id, refType: ev.refType ?? null, refId: ev.refId ?? null },
    sound: "default",
    priority: ev.severity === "urgent" ? "high" : "default",
  }));
}

/** Sends push for an event to every registered device of an active session and prunes dead tokens. */
export async function notifyEvent(env: Env, ev: EventOut): Promise<void> {
  if (!shouldPush(env, ev)) return;
  const rows = await env.DB.prepare(
    `SELECT p.expo_push_token AS token FROM push_tokens p JOIN sessions s ON s.id = p.session_id WHERE s.revoked_at IS NULL`,
  ).all<{ token: string }>();
  const tokens = rows.results.map((r) => r.token);
  if (tokens.length === 0) return;
  const messages = buildPushMessages(tokens, ev);
  const tickets = await senderFactory(env).send(messages);
  const dead = messages.filter((_, i) => tickets[i]?.details?.error === "DeviceNotRegistered").map((m) => m.to);
  if (dead.length) {
    await env.DB.batch(dead.map((t) => env.DB.prepare("DELETE FROM push_tokens WHERE expo_push_token = ?").bind(t)));
  }
}

/** Fire-and-forget push via waitUntil so the response is never blocked. */
export function pushInBackground(env: Env, ctx: WaitUntil | undefined, ev: EventOut) {
  if (!shouldPush(env, ev)) return;
  const p = notifyEvent(env, ev).catch((err) => console.error("push error", err instanceof Error ? err.message : err));
  if (ctx) ctx.waitUntil(p);
}
