import { createExecutionContext, env, waitOnExecutionContext } from "cloudflare:test";
import { vi } from "vitest";
import worker from "../src/index";

export const ADMIN = env.ADMIN_BOOTSTRAP_SECRET!;
export const BASE = "https://cc.test";

let ipCounter = 0;
/** Each test gets its own fake client IP so per-IP limits don't leak between tests. */
export const freshIp = () => `10.0.${Math.floor(++ipCounter / 250)}.${ipCounter % 250}`;

export interface Res<T = any> {
  status: number;
  body: T;
  headers: Headers;
}

export async function call<T = any>(
  method: string,
  path: string,
  opts: { token?: string; body?: unknown; ip?: string; headers?: Record<string, string>; rawBody?: string } = {},
): Promise<Res<T>> {
  const headers: Record<string, string> = { ...(opts.headers ?? {}) };
  if (opts.token) headers.Authorization = `Bearer ${opts.token}`;
  if (opts.body !== undefined || opts.rawBody !== undefined) headers["Content-Type"] ??= "application/json";
  headers["CF-Connecting-IP"] = opts.ip ?? "192.0.2.1";
  const req = new Request(BASE + path, {
    method,
    headers,
    body: opts.rawBody ?? (opts.body !== undefined ? JSON.stringify(opts.body) : undefined),
  });
  const ctx = createExecutionContext();
  const res = await worker.fetch(req, env, ctx);
  await waitOnExecutionContext(ctx); // let background pushes finish
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null, headers: res.headers };
}

export async function pairingCode(role: "owner" | "viewer" = "owner", name = "Test device") {
  const r = await call("POST", "/v1/admin/pairing-codes", { token: ADMIN, body: { name, role } });
  if (r.status !== 201) throw new Error(`pairing code failed: ${r.status} ${JSON.stringify(r.body)}`);
  return r.body.code as string;
}

export async function pair(role: "owner" | "viewer" = "owner", deviceName = "Phone") {
  const code = await pairingCode(role);
  const r = await call("POST", "/v1/auth/pair", { body: { code, deviceName, platform: "ios" }, ip: freshIp() });
  if (r.status !== 201) throw new Error(`pair failed: ${r.status} ${JSON.stringify(r.body)}`);
  return r.body as { accessToken: string; refreshToken: string; sessionId: string; user: { id: string; role: string } };
}

export async function agentToken(agentId: string) {
  const r = await call("POST", "/v1/admin/agent-tokens", { token: ADMIN, body: { agentId } });
  if (r.status !== 201) throw new Error(`agent token failed: ${r.status}`);
  return r.body.token as string;
}

/** Stubs global fetch so Expo push calls are recorded instead of sent. */
export function stubPush(response: (messages: any[]) => unknown = (m) => ({ data: m.map(() => ({ status: "ok", id: "t" })) })) {
  const calls: any[][] = [];
  const spy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input: any, init?: any) => {
    const url = typeof input === "string" ? input : input.url;
    if (!String(url).startsWith("https://exp.host/")) throw new Error(`unexpected fetch ${url}`);
    const msgs = JSON.parse(init.body);
    calls.push(msgs);
    return new Response(JSON.stringify(response(msgs)), { status: 200, headers: { "Content-Type": "application/json" } });
  });
  return { calls, spy };
}

export const approvalBody = (over: Record<string, unknown> = {}) => ({
  title: "Open a PR fixing subtitle overflow",
  action: "github.open_pr",
  why: "Subtitles overflow on 9:16 renders.",
  expectedResult: "A PR with the fix and a test.",
  risks: "Could change caption layout.",
  risk: "medium",
  reversible: true,
  rollback: "Close the PR.",
  payload: { repo: "owner/repo", branch: "ops/fix-subtitles" },
  ...over,
});

export { env };
