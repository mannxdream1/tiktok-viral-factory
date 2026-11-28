import type { Env } from "../env";
import { eventInsert, mapEvent, nowIso, type EventRow } from "./db";
import { pushInBackground, type WaitUntil } from "./push";

/** Marks pending approvals past expiresAt as "expired" and writes one event each. */
export async function expirePending(env: Env, ctx?: WaitUntil): Promise<number> {
  const now = nowIso();
  const due = await env.DB.prepare(
    "SELECT id, title, requested_by FROM approvals WHERE status = 'pending' AND expires_at IS NOT NULL AND expires_at <= ? LIMIT 100",
  )
    .bind(now)
    .all<{ id: string; title: string; requested_by: string }>();
  let n = 0;
  for (const a of due.results) {
    const res = await env.DB.batch([
      env.DB.prepare("UPDATE approvals SET status = 'expired', updated_at = ? WHERE id = ? AND status = 'pending'").bind(now, a.id),
      eventInsert(
        env.DB,
        {
          actor: "system",
          kind: "approval.expired",
          severity: "update",
          title: `Approval expired: ${a.title}`,
          refType: "approval",
          refId: a.id,
          data: { requestedBy: a.requested_by },
        },
        { onlyIfPreviousChanged: true },
      ),
      env.DB.prepare("UPDATE approvals SET updated_seq = last_insert_rowid() WHERE id = ? AND changes() = 1").bind(a.id),
    ]);
    const row = res[1]?.results?.[0] as EventRow | undefined;
    if (row) {
      n++;
      pushInBackground(env, ctx, mapEvent(row));
    }
  }
  return n;
}
