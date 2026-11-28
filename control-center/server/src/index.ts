import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { cors } from "hono/cors";
import type { AppEnv, Env } from "./env";
import { expirePending } from "./lib/approvals";
import { ApiError } from "./lib/errors";
import authRoutes from "./routes/auth";
import dataRoutes from "./routes/data";
import aiRoutes from "./routes/ai";

const MAX_BODY_BYTES = 64 * 1024;
const AI_MAX_BODY_BYTES = 12 * 1024 * 1024;

const SECURITY_HEADERS: Record<string, string> = {
  "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
  "Strict-Transport-Security": "max-age=63072000; includeSubDomains",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "no-referrer",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cache-Control": "no-store",
};

const errorJson = (code: string, message: string) => ({ error: { code, message } });

const app = new Hono<AppEnv>();

// Security headers on every response, including errors and 404s.
app.use("*", async (c, next) => {
  await next();
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) c.res.headers.set(k, v);
});

app.use(
  "*",
  cors({
    origin: (origin, c) => {
      const allowed = (c.env.ALLOWED_ORIGINS ?? "")
        .split(",")
        .map((s: string) => s.trim())
        .filter(Boolean);
      return allowed.includes(origin) ? origin : null;
    },
    allowMethods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    allowHeaders: ["Authorization", "Content-Type"],
    maxAge: 600,
  }),
);

// AI requests may carry reference files (base64), so /v1/ai gets a 12 MB limit; everything else stays at 64 KB.
const smallBody = bodyLimit({
  maxSize: MAX_BODY_BYTES,
  onError: (c) => c.json(errorJson("payload_too_large", `Body must be at most ${MAX_BODY_BYTES} bytes.`), 413),
});
const aiBody = bodyLimit({
  maxSize: AI_MAX_BODY_BYTES,
  onError: (c) => c.json(errorJson("payload_too_large", "Attachments are too large: keep the whole request under 12 MB."), 413),
});
app.use("*", (c, next) => (c.req.path.startsWith("/v1/ai/") ? aiBody(c, next) : smallBody(c, next)));

app.get("/v1/health", (c) => c.json({ ok: true, version: c.env.APP_VERSION ?? "1.0.0" }));
app.route("/v1", authRoutes);
app.route("/v1", aiRoutes);
app.route("/v1", dataRoutes);

app.notFound((c) => c.json(errorJson("not_found", "No such endpoint."), 404));

app.onError((err, c) => {
  if (err instanceof ApiError) return c.json(errorJson(err.code, err.message), err.status as 400);
  const status = (err as { status?: number }).status;
  if (typeof status === "number" && status >= 400 && status < 500) {
    return c.json(errorJson("bad_request", err.message || "Bad request."), status as 400);
  }
  console.error("unhandled error", err instanceof Error ? err.stack ?? err.message : err);
  return c.json(errorJson("internal", "Internal server error."), 500);
});

export default {
  fetch: app.fetch,
  async scheduled(_controller: ScheduledController, env: Env, ctx: ExecutionContext) {
    await expirePending(env, ctx);
    const now = Math.floor(Date.now() / 1000);
    await env.DB.batch([
      env.DB.prepare("DELETE FROM rate_limits WHERE window_start < ?").bind(now - 3600),
      env.DB.prepare("DELETE FROM pairing_codes WHERE expires_at < ?").bind(new Date(Date.now() - 86_400_000).toISOString()),
    ]);
  },
} satisfies ExportedHandler<Env>;
