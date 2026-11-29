import { createExecutionContext, createScheduledController, waitOnExecutionContext } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import worker from "../src/index";
import { agentToken, approvalBody, call, env, pair, stubPush } from "./helpers";

async function setup() {
  const push = stubPush();
  const owner = await pair("owner");
  await call("POST", "/v1/push/register", { token: owner.accessToken, body: { expoPushToken: "ExponentPushToken[owner1]", platform: "ios" } });
  const viewer = await pair("viewer");
  const ops = await agentToken("ops-commander");
  const docs = await agentToken("docs-writer");
  push.calls.length = 0;
  return { push, owner: owner.accessToken, viewer: viewer.accessToken, ops, docs };
}

const decide = (token: string, id: string, decision: string, extra: Record<string, unknown> = {}) =>
  call("POST", `/v1/approvals/${id}/decision`, { token, body: { decision, clientId: `c-${Math.random().toString(36).slice(2)}`, ...extra } });

describe("approval lifecycle", () => {
  it("request -> push -> approve -> execute writes events", async () => {
    const t = await setup();
    const req = await call("POST", "/v1/approvals", { token: t.ops, body: approvalBody() });
    expect(req.status).toBe(201);
    const a = req.body.approval;
    expect(a.status).toBe("pending");
    expect(a.requestedBy).toBe("ops-commander");
    expect(Date.parse(a.expiresAt) - Date.parse(a.createdAt)).toBeGreaterThan(71 * 3600_000);

    // Push sent with a minimal payload: no payload/secrets.
    expect(t.push.calls).toHaveLength(1);
    const msg = t.push.calls[0]![0];
    expect(msg.to).toBe("ExponentPushToken[owner1]");
    expect(msg.data).toEqual({ eventId: expect.any(String), refType: "approval", refId: a.id });
    expect(JSON.stringify(msg)).not.toContain("ops/fix-subtitles");

    // Cannot execute before approval.
    expect((await call("POST", `/v1/approvals/${a.id}/execution`, { token: t.ops, body: { ok: true, summary: "x" } })).status).toBe(409);

    const d = await decide(t.owner, a.id, "approve", { note: "go" });
    expect(d.status).toBe(200);
    expect(d.body.approval.status).toBe("approved");
    expect(d.body.approval.decision).toMatchObject({ decision: "approve", by: "owner", note: "go" });

    // Another agent cannot execute it (and can't even see it).
    expect((await call("POST", `/v1/approvals/${a.id}/execution`, { token: t.docs, body: { ok: true, summary: "x" } })).status).toBe(404);
    // Owner cannot report execution.
    expect((await call("POST", `/v1/approvals/${a.id}/execution`, { token: t.owner, body: { ok: true, summary: "x" } })).status).toBe(403);

    const ex = await call("POST", `/v1/approvals/${a.id}/execution`, {
      token: t.ops,
      body: { ok: true, summary: "PR opened", artifacts: [{ name: "PR", url: "https://github.com/owner/repo/pull/1" }] },
    });
    expect(ex.status).toBe(200);
    expect(ex.body.approval.status).toBe("executed");
    expect(ex.body.approval.execution).toMatchObject({ ok: true, summary: "PR opened" });
    // Executing twice is rejected.
    expect((await call("POST", `/v1/approvals/${a.id}/execution`, { token: t.ops, body: { ok: true, summary: "again" } })).status).toBe(409);

    const kinds = await env.DB.prepare("SELECT kind FROM events WHERE ref_id = ? ORDER BY seq").bind(a.id).all<{ kind: string }>();
    expect(kinds.results.map((r) => r.kind)).toEqual(["approval.requested", "approval.decided", "approval.executed"]);
  });

  it("failed execution sets failed and is urgent", async () => {
    const t = await setup();
    const a = (await call("POST", "/v1/approvals", { token: t.ops, body: approvalBody() })).body.approval;
    await decide(t.owner, a.id, "approve");
    t.push.calls.length = 0;
    const ex = await call("POST", `/v1/approvals/${a.id}/execution`, { token: t.ops, body: { ok: false, summary: "CI failed" } });
    expect(ex.body.approval.status).toBe("failed");
    expect(t.push.calls).toHaveLength(1);
  });

  it("reject, request_revision and cancel", async () => {
    const t = await setup();
    const mk = async () => (await call("POST", "/v1/approvals", { token: t.ops, body: approvalBody() })).body.approval;
    const a1 = await mk();
    expect((await decide(t.owner, a1.id, "reject")).body.approval.status).toBe("rejected");
    expect((await decide(t.owner, a1.id, "approve")).status).toBe(409);
    expect((await decide(t.owner, a1.id, "cancel")).status).toBe(409);

    const a2 = await mk();
    expect((await decide(t.owner, a2.id, "request_revision", { note: "smaller PR" })).body.approval.status).toBe("revision_requested");

    const a3 = await mk();
    expect((await decide(t.owner, a3.id, "cancel")).body.approval.status).toBe("cancelled");

    // Cancel also works on approved-but-not-executed, and blocks execution.
    const a4 = await mk();
    await decide(t.owner, a4.id, "approve");
    expect((await decide(t.owner, a4.id, "cancel")).body.approval.status).toBe("cancelled");
    expect((await call("POST", `/v1/approvals/${a4.id}/execution`, { token: t.ops, body: { ok: true, summary: "x" } })).status).toBe(409);

    const decided = await env.DB.prepare("SELECT count(*) AS n FROM events WHERE kind = 'approval.decided'").first<{ n: number }>();
    expect(decided!.n).toBe(5);
  });

  it("high-risk approve requires confirmHighRisk", async () => {
    const t = await setup();
    const a = (await call("POST", "/v1/approvals", { token: t.ops, body: approvalBody({ risk: "high", reversible: false }) })).body.approval;
    const no = await decide(t.owner, a.id, "approve");
    expect(no.status).toBe(400);
    expect(no.body.error.code).toBe("confirm_high_risk_required");
    expect((await decide(t.owner, a.id, "approve", { confirmHighRisk: false })).status).toBe(400);
    const yes = await decide(t.owner, a.id, "approve", { confirmHighRisk: true });
    expect(yes.status).toBe(200);
    expect(yes.body.approval.decision.confirmedHighRisk).toBe(true);
    // Rejecting a high-risk request needs no confirmation.
    const b = (await call("POST", "/v1/approvals", { token: t.ops, body: approvalBody({ risk: "high" }) })).body.approval;
    expect((await decide(t.owner, b.id, "reject")).status).toBe(200);
  });

  it("decisions are idempotent on clientId", async () => {
    const t = await setup();
    const a = (await call("POST", "/v1/approvals", { token: t.ops, body: approvalBody() })).body.approval;
    const body = { decision: "approve", clientId: "offline-123" };
    const d1 = await call("POST", `/v1/approvals/${a.id}/decision`, { token: t.owner, body });
    const d2 = await call("POST", `/v1/approvals/${a.id}/decision`, { token: t.owner, body });
    expect(d1.status).toBe(200);
    expect(d2.status).toBe(200);
    expect(d2.body.replayed).toBe(true);
    expect(d2.body.approval.status).toBe("approved");
    const n = await env.DB.prepare("SELECT count(*) AS n FROM events WHERE kind = 'approval.decided'").first<{ n: number }>();
    expect(n!.n).toBe(1);
    // Same clientId with a different decision is a conflict.
    const d3 = await call("POST", `/v1/approvals/${a.id}/decision`, { token: t.owner, body: { decision: "cancel", clientId: "offline-123" } });
    expect(d3.status).toBe(409);
    // clientId is required.
    expect((await call("POST", `/v1/approvals/${a.id}/decision`, { token: t.owner, body: { decision: "cancel" } })).status).toBe(400);
  });

  it("approval requests are idempotent on optional clientId", async () => {
    const t = await setup();
    const r1 = await call("POST", "/v1/approvals", { token: t.ops, body: approvalBody({ clientId: "req-1" }) });
    const r2 = await call("POST", "/v1/approvals", { token: t.ops, body: approvalBody({ clientId: "req-1" }) });
    expect(r1.status).toBe(201);
    expect(r2.status).toBe(200);
    expect(r2.body.approval.id).toBe(r1.body.approval.id);
  });

  it("validates approval requests", async () => {
    const t = await setup();
    const r = await call("POST", "/v1/approvals", { token: t.ops, body: approvalBody({ risk: "extreme", title: "" }) });
    expect(r.status).toBe(400);
    expect(r.body.error.message).toMatch(/risk|title/);
    const extra = await call("POST", "/v1/approvals", { token: t.ops, body: approvalBody({ status: "approved" }) });
    expect(extra.status).toBe(400);
  });
});

describe("role checks", () => {
  it("viewer reads but can't decide, message, pause or manage agents", async () => {
    const t = await setup();
    const a = (await call("POST", "/v1/approvals", { token: t.ops, body: approvalBody() })).body.approval;
    expect((await call("GET", "/v1/approvals", { token: t.viewer })).status).toBe(200);
    expect((await call("GET", `/v1/approvals/${a.id}`, { token: t.viewer })).status).toBe(200);
    expect((await decide(t.viewer, a.id, "approve")).status).toBe(403);
    expect((await call("POST", "/v1/messages", { token: t.viewer, body: { text: "hi", clientId: "v1" } })).status).toBe(403);
    expect((await call("POST", "/v1/control/pause", { token: t.viewer, body: {} })).status).toBe(403);
    expect((await call("PATCH", "/v1/agents/ops-commander", { token: t.viewer, body: { enabled: false } })).status).toBe(403);
    expect((await call("GET", "/v1/export", { token: t.viewer })).status).toBe(403);
    expect((await call("POST", "/v1/push/register", { token: t.viewer, body: { expoPushToken: "ExponentPushToken[v]", platform: "android" } })).status).toBe(200);
  });

  it("agents can't decide, pause, resume, toggle agents, sync or export", async () => {
    const t = await setup();
    const a = (await call("POST", "/v1/approvals", { token: t.ops, body: approvalBody() })).body.approval;
    expect((await decide(t.ops, a.id, "approve")).status).toBe(403);
    expect((await call("POST", "/v1/control/pause", { token: t.ops, body: {} })).status).toBe(403);
    expect((await call("POST", "/v1/control/resume", { token: t.ops })).status).toBe(403);
    expect((await call("PATCH", "/v1/agents/ops-commander", { token: t.ops, body: { enabled: true } })).status).toBe(403);
    expect((await call("GET", "/v1/sync", { token: t.ops })).status).toBe(403);
    expect((await call("GET", "/v1/events", { token: t.ops })).status).toBe(403);
    expect((await call("GET", "/v1/export", { token: t.ops })).status).toBe(403);
    expect((await call("POST", "/v1/messages", { token: t.ops, body: { text: "x", clientId: "a" } })).status).toBe(403);
    expect((await call("POST", "/v1/push/register", { token: t.ops, body: { expoPushToken: "ExponentPushToken[a]", platform: "ios" } })).status).toBe(403);
    // Owner can't request approvals (agent-only).
    expect((await call("POST", "/v1/approvals", { token: t.owner, body: approvalBody() })).status).toBe(403);
  });

  it("an agent sees only its own approvals", async () => {
    const t = await setup();
    const mine = (await call("POST", "/v1/approvals", { token: t.ops, body: approvalBody({ title: "ops one" }) })).body.approval;
    const theirs = (await call("POST", "/v1/approvals", { token: t.docs, body: approvalBody({ title: "docs one" }) })).body.approval;
    const list = await call("GET", "/v1/approvals", { token: t.ops });
    expect(list.body.approvals.map((x: any) => x.id)).toEqual([mine.id]);
    expect((await call("GET", `/v1/approvals/${theirs.id}`, { token: t.ops })).status).toBe(404);
    expect((await call("GET", `/v1/approvals/${mine.id}`, { token: t.ops })).status).toBe(200);
    const ownerList = await call("GET", "/v1/approvals?status=pending", { token: t.owner });
    expect(ownerList.body.approvals).toHaveLength(2);
  });

  it("agents cannot forge reserved event kinds", async () => {
    const t = await setup();
    const r = await call("POST", "/v1/events", { token: t.ops, body: { kind: "approval.decided", severity: "update", title: "fake" } });
    expect(r.status).toBe(400);
    const r2 = await call("POST", "/v1/events", { token: t.ops, body: { kind: "control.resumed", severity: "update", title: "fake" } });
    expect(r2.status).toBe(400);
  });
});

describe("emergency pause and disabled agents", () => {
  it("pause -> agent writes get 423 except POST /events; resume restores", async () => {
    const t = await setup();
    const a = (await call("POST", "/v1/approvals", { token: t.ops, body: approvalBody() })).body.approval;
    const other = (await call("POST", "/v1/approvals", { token: t.ops, body: approvalBody() })).body.approval;
    await decide(t.owner, a.id, "approve");
    t.push.calls.length = 0;

    const p = await call("POST", "/v1/control/pause", { token: t.owner, body: { reason: "something is off" } });
    expect(p.status).toBe(200);
    expect(p.body).toMatchObject({ paused: true, pausedBy: "owner", reason: "something is off" });
    expect(t.push.calls).toHaveLength(1); // pauses push
    expect((await call("GET", "/v1/control", { token: t.ops })).body.paused).toBe(true);

    expect((await call("POST", `/v1/approvals/${a.id}/execution`, { token: t.ops, body: { ok: true, summary: "x" } })).status).toBe(423);
    expect((await call("POST", "/v1/approvals", { token: t.ops, body: approvalBody() })).status).toBe(423);
    expect((await call("POST", "/v1/messages/ack", { token: t.ops, body: { ids: ["x"] } })).status).toBe(423);
    const report = await call("POST", "/v1/events", { token: t.ops, body: { kind: "report", severity: "report", title: "stopping work" } });
    expect(report.status).toBe(201);
    // Reads still work.
    expect((await call("GET", "/v1/approvals", { token: t.ops })).status).toBe(200);
    // Owner can still decide while paused.
    expect((await decide(t.owner, other.id, "reject")).status).toBe(200);

    const r = await call("POST", "/v1/control/resume", { token: t.owner });
    expect(r.body).toEqual({ paused: false });
    const ex = await call("POST", `/v1/approvals/${a.id}/execution`, { token: t.ops, body: { ok: true, summary: "done" } });
    expect(ex.status).toBe(200);
    const kinds = await env.DB.prepare("SELECT kind FROM events WHERE kind LIKE 'control.%' ORDER BY seq").all<{ kind: string }>();
    expect(kinds.results.map((k) => k.kind)).toEqual(["control.paused", "control.resumed"]);
  });

  it("a disabled agent gets 403 on every write, including reports", async () => {
    const t = await setup();
    const d = await call("PATCH", "/v1/agents/ops-commander", { token: t.owner, body: { enabled: false } });
    expect(d.status).toBe(200);
    expect(d.body.agent.enabled).toBe(false);
    const r = await call("POST", "/v1/events", { token: t.ops, body: { kind: "report", severity: "report", title: "hi" } });
    expect(r.status).toBe(403);
    expect(r.body.error.code).toBe("agent_disabled");
    expect((await call("POST", "/v1/approvals", { token: t.ops, body: approvalBody() })).status).toBe(403);
    // Other agents unaffected.
    expect((await call("POST", "/v1/events", { token: t.docs, body: { kind: "report", severity: "report", title: "hi" } })).status).toBe(201);
    const ev = await env.DB.prepare("SELECT kind FROM events WHERE kind = 'agent.disabled'").all();
    expect(ev.results).toHaveLength(1);
    await call("PATCH", "/v1/agents/ops-commander", { token: t.owner, body: { enabled: true } });
    expect((await call("POST", "/v1/events", { token: t.ops, body: { kind: "report", severity: "report", title: "back" } })).status).toBe(201);
  });
});

describe("expiry", () => {
  it("pending approvals past expiresAt expire lazily on read", async () => {
    const t = await setup();
    const a = (await call("POST", "/v1/approvals", { token: t.ops, body: approvalBody() })).body.approval;
    await env.DB.prepare("UPDATE approvals SET expires_at = ? WHERE id = ?").bind(new Date(Date.now() - 1000).toISOString(), a.id).run();
    const g = await call("GET", `/v1/approvals/${a.id}`, { token: t.owner });
    expect(g.body.approval.status).toBe("expired");
    expect((await decide(t.owner, a.id, "approve")).status).toBe(409);
    const ev = await env.DB.prepare("SELECT actor FROM events WHERE kind = 'approval.expired'").all();
    expect(ev.results).toEqual([{ actor: "system" }]);
  });

  it("the scheduled handler expires approvals too", async () => {
    const t = await setup();
    const a = (await call("POST", "/v1/approvals", { token: t.ops, body: approvalBody() })).body.approval;
    await env.DB.prepare("UPDATE approvals SET expires_at = ? WHERE id = ?").bind(new Date(Date.now() - 1000).toISOString(), a.id).run();
    const ctx = createExecutionContext();
    await worker.scheduled(createScheduledController(), env, ctx);
    await waitOnExecutionContext(ctx);
    const row = await env.DB.prepare("SELECT status FROM approvals WHERE id = ?").bind(a.id).first<{ status: string }>();
    expect(row!.status).toBe("expired");
  });
});
