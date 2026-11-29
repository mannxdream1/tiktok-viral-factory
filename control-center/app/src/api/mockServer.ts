/**
 * In-memory fake of the Control Center server, implementing CONTRACT.md closely enough
 * that the app is fully clickable without a backend (EXPO_PUBLIC_MOCK=1) and so tests can
 * exercise the real ApiClient end to end. It exposes a fetch-compatible function.
 */
import type { FetchLike, ResponseLike } from './client';
import { buildSeed } from './seed';
import type { Agent, Approval, Control, Decision, Event, Message, Session } from './types';

interface MockSession extends Session {
  revoked: boolean;
  pushToken?: string;
}

export interface MockState {
  seq: number;
  events: Event[];
  approvals: Approval[];
  messages: Message[];
  agents: Agent[];
  control: Control;
  sessions: MockSession[];
  access: Record<string, { sid: string; exp: number }>;
  refresh: Record<string, { sid: string; used: boolean }>;
  decisionKeys: Record<string, string>; // clientId -> approval id
}

export interface MockServerOptions {
  now?: () => number;
  accessTtlMs?: number;
  /** Delay before an approved approval is "executed" by the fake agent. 0 disables. */
  autoExecuteMs?: number;
  /** Whether the fake agent replies to chat messages. */
  autoReply?: boolean;
  state?: MockState;
}

function rand(n = 24): string {
  const a = 'abcdefghijklmnopqrstuvwxyz0123456789';
  let s = '';
  for (let i = 0; i < n; i++) s += a[Math.floor(Math.random() * a.length)];
  return s;
}

class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export class MockServer {
  state: MockState;
  /** Simulate network loss: requests reject like fetch does when offline. */
  online = true;
  /** Count of requests per "METHOD path" (tests use it to assert idempotency). */
  calls: Record<string, number> = {};
  onChange?: () => void;
  private readonly now: () => number;
  private readonly accessTtlMs: number;
  private readonly autoExecuteMs: number;
  private readonly autoReply: boolean;

  constructor(opts: MockServerOptions = {}) {
    this.now = opts.now ?? Date.now;
    this.accessTtlMs = opts.accessTtlMs ?? 15 * 60_000;
    this.autoExecuteMs = opts.autoExecuteMs ?? 0;
    this.autoReply = opts.autoReply ?? false;
    this.state = opts.state ?? MockServer.freshState(this.now());
  }

  static freshState(now: number): MockState {
    const seed = buildSeed(now);
    const events = seed.events.map((e, i) => ({ ...e, seq: i + 1 }));
    return {
      seq: events.length,
      events,
      approvals: seed.approvals,
      messages: seed.messages,
      agents: seed.agents,
      control: { paused: false },
      sessions: [
        { id: 'ses_ipad', deviceName: "Owner's iPad", platform: 'ios', createdAt: new Date(now - 9 * 86400e3).toISOString(), lastUsedAt: new Date(now - 2 * 86400e3).toISOString(), revoked: false, role: 'owner' },
      ],
      access: {},
      refresh: {},
      decisionKeys: {},
    };
  }

  private iso() {
    return new Date(this.now()).toISOString();
  }

  private addEvent(e: Omit<Event, 'id' | 'seq' | 'ts'>): Event {
    const seq = ++this.state.seq;
    const ev: Event = { id: `evt_${seq}_${rand(6)}`, seq, ts: this.iso(), ...e };
    this.state.events.push(ev);
    return ev;
  }

  private issue(sid: string) {
    const accessToken = `mock.${rand(32)}`;
    const refreshToken = rand(43);
    this.state.access[accessToken] = { sid, exp: this.now() + this.accessTtlMs };
    this.state.refresh[refreshToken] = { sid, used: false };
    return { accessToken, refreshToken };
  }

  private revoke(sid: string) {
    const s = this.state.sessions.find((x) => x.id === sid);
    if (s) s.revoked = true;
    for (const [k, v] of Object.entries(this.state.access)) if (v.sid === sid) delete this.state.access[k];
  }

  private authenticate(headers: Record<string, string>): MockSession {
    const h = headers.Authorization ?? headers.authorization ?? '';
    const token = h.startsWith('Bearer ') ? h.slice(7) : '';
    const a = this.state.access[token];
    if (!a || a.exp < this.now()) throw new HttpError(401, 'unauthorized', 'Access token missing or expired');
    const s = this.state.sessions.find((x) => x.id === a.sid);
    if (!s || s.revoked) throw new HttpError(401, 'unauthorized', 'Session revoked');
    s.lastUsedAt = this.iso();
    return s;
  }

  /** The fake agent runs an approved request after autoExecuteMs (unless paused or cancelled). */
  scheduleExecution(a: Approval) {
    if (this.autoExecuteMs <= 0) return;
    setTimeout(() => {
      const s = this.state;
      if (a.status !== 'approved' || s.control.paused) return;
      const team = s.agents.find((x) => x.id === a.requestedBy)?.team;
      a.status = 'executed';
      a.execution = { at: this.iso(), ok: true, summary: `Done: ${a.title}.`, artifacts: [{ name: 'run-log.txt', url: 'https://example.invalid/artifacts/run-log.txt' }] };
      this.addEvent({ actor: `agent:${a.requestedBy}`, kind: 'approval.executed', severity: 'update', title: `Executed: ${a.title}`, team, refType: 'approval', refId: a.id });
      this.onChange?.();
    }, this.autoExecuteMs);
  }

  /** After restoring a snapshot, re-arm execution for anything approved but not yet run. */
  resumeExecutions() {
    this.state.approvals.filter((a) => a.status === 'approved' && !a.execution).forEach((a) => this.scheduleExecution(a));
  }

  /** Expire every access token now (tests use it to force the 401 -> refresh path). */
  expireAccessTokens() {
    for (const v of Object.values(this.state.access)) v.exp = 0;
  }

  fetch: FetchLike = async (url, init) => {
    if (!this.online) throw new TypeError('Network request failed');
    const u = new URL(url);
    const method = (init.method ?? 'GET').toUpperCase();
    const key = `${method} ${u.pathname}`;
    this.calls[key] = (this.calls[key] ?? 0) + 1;
    const body = init.body ? JSON.parse(String(init.body)) : {};
    const headers = (init.headers ?? {}) as Record<string, string>;
    try {
      const out = this.route(method, u.pathname, u.searchParams, body, headers);
      this.onChange?.();
      return respond(200, out);
    } catch (e) {
      if (e instanceof HttpError) return respond(e.status, { error: { code: e.code, message: e.message } });
      return respond(500, { error: { code: 'internal', message: String(e) } });
    }
  };

  private route(method: string, path: string, q: URLSearchParams, body: any, headers: Record<string, string>): unknown {
    const s = this.state;
    const m = (re: RegExp) => path.match(re);
    if (method === 'GET' && path === '/v1/health') return { ok: true, version: 'mock-1' };

    if (method === 'POST' && path === '/v1/auth/pair') {
      const code = String(body.code ?? '');
      if (!/^[A-Z0-9]{8}$/.test(code)) throw new HttpError(400, 'invalid_code', 'Pairing code must be 8 letters or digits');
      const sid = `ses_${rand(10)}`;
      s.sessions.push({ id: sid, deviceName: body.deviceName, platform: body.platform, createdAt: this.iso(), lastUsedAt: this.iso(), revoked: false, role: 'owner' });
      this.addEvent({ actor: 'owner', kind: 'login', severity: 'report', title: `Device paired: ${body.deviceName ?? 'unknown'}`, refType: 'session', refId: sid });
      return { ...this.issue(sid), user: { id: 'owner', role: 'owner', name: 'Owner' } };
    }

    if (method === 'POST' && path === '/v1/auth/refresh') {
      const r = s.refresh[String(body.refreshToken ?? '')];
      if (!r) throw new HttpError(401, 'invalid_refresh', 'Unknown refresh token');
      const ses = s.sessions.find((x) => x.id === r.sid);
      if (r.used) {
        this.revoke(r.sid);
        this.addEvent({ actor: 'system', kind: 'login', severity: 'urgent', title: 'Refresh token reuse detected; session revoked', refType: 'session', refId: r.sid });
        throw new HttpError(401, 'refresh_reused', 'Refresh token reuse detected');
      }
      if (!ses || ses.revoked) throw new HttpError(401, 'session_revoked', 'Session revoked');
      r.used = true;
      return this.issue(r.sid);
    }

    const me = this.authenticate(headers);

    if (method === 'POST' && path === '/v1/auth/logout') {
      this.revoke(me.id);
      this.addEvent({ actor: 'owner', kind: 'login', severity: 'report', title: 'Logged out', refType: 'session', refId: me.id });
      return { ok: true };
    }
    if (method === 'GET' && path === '/v1/sessions') {
      return { sessions: s.sessions.filter((x) => !x.revoked).map(({ revoked, pushToken, ...rest }) => ({ ...rest, current: rest.id === me.id })) };
    }
    let mm = m(/^\/v1\/sessions\/([^/]+)$/);
    if (method === 'DELETE' && mm) {
      this.revoke(decodeURIComponent(mm[1]));
      this.addEvent({ actor: 'owner', kind: 'login', severity: 'update', title: 'Remote logout of a session', refType: 'session', refId: mm[1] });
      return { ok: true };
    }

    if (method === 'GET' && path === '/v1/sync') {
      const since = Number(q.get('since') ?? 0);
      const limit = Math.min(Number(q.get('limit') ?? 200), 500);
      const events = s.events.filter((e) => e.seq > since).slice(0, limit);
      const cursor = events.length ? events[events.length - 1].seq : Math.max(since, 0);
      const sinceTs = since > 0 ? s.events.find((e) => e.seq === since)?.ts : undefined;
      const changedIds = new Set(events.filter((e) => e.refType === 'approval').map((e) => e.refId));
      return {
        events,
        approvals: since === 0 || !sinceTs ? s.approvals : s.approvals.filter((a) => changedIds.has(a.id)),
        messages: sinceTs ? s.messages.filter((x) => x.ts > sinceTs || events.some((e) => e.refId === x.id)) : s.messages,
        agents: s.agents,
        control: s.control,
        cursor,
      };
    }

    if (method === 'GET' && path === '/v1/events') {
      const text = (q.get('q') ?? '').toLowerCase();
      const before = q.get('before') ? Number(q.get('before')) : Infinity;
      const limit = Number(q.get('limit') ?? 50);
      const list = s.events
        .filter((e) => e.seq < before)
        .filter((e) => !q.get('kind') || e.kind === q.get('kind'))
        .filter((e) => !q.get('severity') || e.severity === q.get('severity'))
        .filter((e) => !q.get('team') || e.team === q.get('team'))
        .filter((e) => !text || `${e.title} ${e.body ?? ''} ${e.actor}`.toLowerCase().includes(text))
        .sort((a, b) => b.seq - a.seq)
        .slice(0, limit);
      return { events: list };
    }

    if (method === 'POST' && path === '/v1/messages') {
      const text = String(body.text ?? '').trim();
      if (!text || !body.clientId) throw new HttpError(400, 'invalid', 'text and clientId are required');
      const existing = s.messages.find((x) => x.clientId === body.clientId);
      if (existing) return existing;
      const msg: Message = { id: `msg_${rand(10)}`, ts: this.iso(), from: 'owner', text, clientId: body.clientId, team: body.team };
      s.messages.push(msg);
      this.addEvent({ actor: 'owner', kind: 'message', severity: 'update', title: `Message: ${text.slice(0, 80)}`, team: body.team, refType: 'message', refId: msg.id });
      if (this.autoReply) {
        const who = body.team === 'studio' ? 'video-production' : body.team === 'tech' ? 'ops-commander' : 'mmannxdream';
        s.messages.push({ id: `msg_${rand(10)}`, ts: new Date(this.now() + 1000).toISOString(), from: `agent:${who}`, text: `Got it. I'll pick this up${s.control.paused ? ' once agents are resumed' : ''} and report back here.`, team: body.team });
      }
      return msg;
    }
    if (method === 'GET' && path === '/v1/messages') {
      const since = q.get('since');
      return { messages: since ? s.messages.filter((x) => x.ts > since) : s.messages };
    }

    if (method === 'GET' && path === '/v1/approvals') {
      const st = q.get('status');
      return { approvals: st ? s.approvals.filter((a) => a.status === st) : s.approvals };
    }
    mm = m(/^\/v1\/approvals\/([^/]+)$/);
    if (method === 'GET' && mm) {
      const a = s.approvals.find((x) => x.id === decodeURIComponent(mm![1]));
      if (!a) throw new HttpError(404, 'not_found', 'Approval not found');
      return a;
    }
    mm = m(/^\/v1\/approvals\/([^/]+)\/decision$/);
    if (method === 'POST' && mm) {
      const a = s.approvals.find((x) => x.id === decodeURIComponent(mm![1]));
      if (!a) throw new HttpError(404, 'not_found', 'Approval not found');
      if (body.clientId && s.decisionKeys[body.clientId] === a.id) return a; // idempotent replay
      const d = body.decision as Decision;
      if (!['approve', 'reject', 'request_revision', 'cancel'].includes(d)) throw new HttpError(400, 'invalid', 'Unknown decision');
      const cancellable = d === 'cancel' && a.status === 'approved';
      if (a.status !== 'pending' && !cancellable) throw new HttpError(409, 'not_pending', `Approval is ${a.status}`);
      if (d === 'approve' && a.risk === 'high' && body.confirmHighRisk !== true) throw new HttpError(400, 'confirm_required', 'High-risk approvals need confirmHighRisk:true');
      a.status = d === 'approve' ? 'approved' : d === 'reject' ? 'rejected' : d === 'cancel' ? 'cancelled' : 'revision_requested';
      a.decision = { decision: d, by: 'owner', at: this.iso(), note: body.note || undefined, confirmedHighRisk: d === 'approve' && a.risk === 'high' ? true : undefined };
      if (body.clientId) s.decisionKeys[body.clientId] = a.id;
      const team = s.agents.find((x) => x.id === a.requestedBy)?.team;
      this.addEvent({ actor: 'owner', kind: 'approval.decided', severity: 'update', title: `${labelFor(d)}: ${a.title}`, team, refType: 'approval', refId: a.id });
      if (d === 'approve') this.scheduleExecution(a);
      return a;
    }

    if (method === 'GET' && path === '/v1/agents') return { agents: s.agents };
    mm = m(/^\/v1\/agents\/([^/]+)$/);
    if (method === 'PATCH' && mm) {
      const ag = s.agents.find((x) => x.id === decodeURIComponent(mm![1]));
      if (!ag) throw new HttpError(404, 'not_found', 'Agent not found');
      ag.enabled = !!body.enabled;
      this.addEvent({ actor: 'owner', kind: ag.enabled ? 'agent.enabled' : 'agent.disabled', severity: 'update', title: `${ag.name} ${ag.enabled ? 'enabled' : 'disabled'} by owner`, team: ag.team, refType: 'agent', refId: ag.id });
      return ag;
    }

    if (method === 'GET' && path === '/v1/control') return s.control;
    if (method === 'POST' && path === '/v1/control/pause') {
      const reason = String(body.reason ?? '').trim();
      if (!reason) throw new HttpError(400, 'invalid', 'A reason is required');
      s.control = { paused: true, pausedAt: this.iso(), pausedBy: 'owner', reason };
      this.addEvent({ actor: 'owner', kind: 'control.paused', severity: 'urgent', title: `Emergency stop: all agents paused`, body: reason });
      return s.control;
    }
    if (method === 'POST' && path === '/v1/control/resume') {
      s.control = { paused: false };
      this.addEvent({ actor: 'owner', kind: 'control.resumed', severity: 'update', title: 'Agents resumed' });
      return s.control;
    }

    if (method === 'POST' && path === '/v1/push/register') {
      me.pushToken = String(body.expoPushToken ?? '');
      this.addEvent({ actor: 'owner', kind: 'push.registered', severity: 'report', title: `Push registered (${body.platform})`, refType: 'session', refId: me.id });
      return { ok: true };
    }
    if (method === 'GET' && path === '/v1/export') {
      this.addEvent({ actor: 'owner', kind: 'download', severity: 'report', title: 'History exported' });
      return { exportedAt: this.iso(), events: s.events, approvals: s.approvals, messages: s.messages, agents: s.agents };
    }

    throw new HttpError(404, 'not_found', `${method} ${path} is not in the contract`);
  }
}

function labelFor(d: Decision) {
  return d === 'approve' ? 'Approved' : d === 'reject' ? 'Rejected' : d === 'cancel' ? 'Cancelled' : 'Revision requested';
}

function respond(status: number, body: unknown): ResponseLike {
  const text = JSON.stringify(body);
  return { status, ok: status >= 200 && status < 300, text: async () => text };
}
