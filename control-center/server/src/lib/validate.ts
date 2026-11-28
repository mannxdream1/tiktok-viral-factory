import type { Context } from "hono";
import { z } from "zod";
import { badRequest, ApiError } from "./errors";

/** Parses a JSON body and validates it, turning problems into clear 400 errors. */
export async function parseBody<T extends z.ZodType>(c: Context, schema: T): Promise<z.infer<T>> {
  const ct = c.req.header("content-type") ?? "";
  if (!ct.toLowerCase().startsWith("application/json")) {
    throw new ApiError(415, "unsupported_media_type", "Content-Type must be application/json.");
  }
  let raw: unknown;
  try {
    raw = await c.req.json();
  } catch {
    throw badRequest("Body is not valid JSON.");
  }
  return check(schema, raw);
}

export function check<T extends z.ZodType>(schema: T, raw: unknown): z.infer<T> {
  const r = schema.safeParse(raw);
  if (!r.success) {
    const msg = r.error.issues
      .slice(0, 5)
      .map((i) => `${i.path.length ? i.path.join(".") : "body"}: ${i.message}`)
      .join("; ");
    throw badRequest(msg);
  }
  return r.data;
}

export const clientIdSchema = z.string().min(1).max(128).regex(/^[A-Za-z0-9._:-]+$/, "use letters, digits, . _ : -");

/** A JSON object whose serialised size stays under `max` bytes. */
export const jsonObject = (max = 16 * 1024) =>
  z
    .record(z.string(), z.unknown())
    .refine((v) => JSON.stringify(v).length <= max, { message: `must serialise to at most ${max} bytes` });

export const intParam = (v: string | undefined, def: number, min: number, max: number, name: string) => {
  if (v === undefined || v === "") return def;
  if (!/^\d+$/.test(v)) throw badRequest(`${name}: must be a non-negative integer`);
  const n = Number(v);
  if (n < min || n > max) throw badRequest(`${name}: must be between ${min} and ${max}`);
  return n;
};
