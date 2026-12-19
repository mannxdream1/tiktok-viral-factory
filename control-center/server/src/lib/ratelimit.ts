import { tooMany } from "./errors";

/**
 * Fixed-window counter stored in D1. Increments the bucket and throws 429 when
 * the count exceeds `limit` within `windowSec`.
 */
export async function hitRateLimit(db: D1Database, key: string, limit: number, windowSec: number): Promise<number> {
  const now = Math.floor(Date.now() / 1000);
  const windowStart = now - (now % windowSec);
  const row = await db
    .prepare(
      `INSERT INTO rate_limits (key, window_start, count) VALUES (?, ?, 1)
       ON CONFLICT(key) DO UPDATE SET
         count = CASE WHEN rate_limits.window_start = excluded.window_start THEN rate_limits.count + 1 ELSE 1 END,
         window_start = excluded.window_start
       RETURNING count`,
    )
    .bind(key, windowStart)
    .first<{ count: number }>();
  const count = row?.count ?? 1;
  if (count > limit) throw tooMany();
  return count;
}

export function clientIp(req: Request): string {
  // On Cloudflare, CF-Connecting-IP is set by the edge and cannot be spoofed by clients.
  return req.headers.get("CF-Connecting-IP") ?? "unknown";
}
