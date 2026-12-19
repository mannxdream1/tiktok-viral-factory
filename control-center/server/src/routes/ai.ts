import { Hono } from "hono";
import { z } from "zod";
import type { AppEnv } from "../env";
import { routeChat, providerList } from "../lib/ai";
import { requireAuth, requireOwner, requireUser } from "../lib/auth";
import { hitRateLimit } from "../lib/ratelimit";
import { parseBody } from "../lib/validate";

const app = new Hono<AppEnv>();
app.use("*", requireAuth);

const part = z.discriminatedUnion("type", [
  z.object({ type: z.literal("text"), text: z.string().max(200_000) }).strict(),
  z.object({ type: z.literal("file"), mime: z.string().regex(/^[\w.+-]+\/[\w.+-]+$/).max(100), name: z.string().min(1).max(200),
    data: z.string().regex(/^[A-Za-z0-9+/=]*$/).max(11_000_000) }).strict(),
]);
const chatSchema = z.object({
  provider: z.string().min(1).max(40),
  model: z.string().max(120).optional(),
  system: z.string().max(20_000),
  messages: z.array(z.object({ role: z.enum(["user", "assistant"]), parts: z.array(part).min(1).max(20) }).strict()).min(1).max(40),
  maxTokens: z.number().int().min(16).max(32_000).optional(),
}).strict();

app.get("/ai/providers", (c) => { requireUser(c, ["owner", "viewer"]); return c.json({ providers: providerList(c.env) }); });

app.post("/ai/chat", async (c) => {
  const p = requireOwner(c);                              // AI spend is the owner's: viewers and agents can't call it
  await hitRateLimit(c.env.DB, `ai:${p.userId}`, Number(c.env.AI_RATE_LIMIT_PER_MINUTE ?? 20), 60);
  const body = await parseBody(c, chatSchema);
  return c.json(await routeChat(c.env, body));
});

export default app;
