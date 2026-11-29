import type {
  Agent,
  Approval,
  ApprovalStatus,
  AuthTokens,
  Control,
  DecisionRequest,
  Event,
  EventQuery,
  Message,
  PairResponse,
  Platform,
  Session,
  SyncResponse,
} from './types';

/** Minimal subset of the WHATWG Response we rely on (lets tests and the mock server avoid a real fetch). */
export interface ResponseLike {
  status: number;
  ok: boolean;
  text(): Promise<string>;
}
export type FetchLike = (url: string, init: RequestInit) => Promise<ResponseLike>;

export interface TokenStore {
  get(): Promise<AuthTokens | null>;
  set(tokens: AuthTokens): Promise<void>;
  clear(): Promise<void>;
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
  /** No HTTP response at all (offline, DNS, timeout). Safe to retry later with the same clientId. */
  get isNetwork(): boolean {
    return this.status === 0;
  }
  /** Worth retrying later: network failure, rate limit, or server-side error. */
  get isRetryable(): boolean {
    return this.status === 0 || this.status === 429 || this.status >= 500;
  }
}

export type AuthLostReason = 'refresh_failed' | 'no_tokens';

export interface ApiClientOptions {
  baseUrl: string;
  tokens: TokenStore;
  fetch?: FetchLike;
  /** Called once when the session can no longer be refreshed. The app returns to pairing. */
  onAuthLost?: (reason: AuthLostReason) => void;
  timeoutMs?: number;
}

interface RequestOptions {
  auth?: boolean;
  query?: Record<string, string | number | undefined>;
}

/** Endpoints may return either the bare entity or `{ <key>: entity }`; the contract does not pin this down. */
function unwrap<T>(value: unknown, key: string): T {
  if (value && typeof value === 'object' && !Array.isArray(value) && key in (value as object)) {
    return (value as Record<string, unknown>)[key] as T;
  }
  return value as T;
}

export function normalizeBaseUrl(url: string): string {
  let u = url.trim();
  if (u && !/^https?:\/\//i.test(u)) u = `https://${u}`;
  return u.replace(/\/+$/, '').replace(/\/v1$/, '');
}

export class ApiClient {
  readonly baseUrl: string;
  private readonly tokens: TokenStore;
  private readonly fetchImpl: FetchLike;
  private readonly onAuthLost?: (reason: AuthLostReason) => void;
  private readonly timeoutMs: number;
  private refreshInFlight: Promise<AuthTokens> | null = null;

  constructor(opts: ApiClientOptions) {
    this.baseUrl = normalizeBaseUrl(opts.baseUrl);
    this.tokens = opts.tokens;
    this.fetchImpl = opts.fetch ?? ((url, init) => fetch(url, init) as Promise<ResponseLike>);
    this.onAuthLost = opts.onAuthLost;
    this.timeoutMs = opts.timeoutMs ?? 15000;
  }

  // ---------- transport ----------

  private buildUrl(path: string, query?: RequestOptions['query']): string {
    const qs = query
      ? Object.entries(query)
          .filter(([, v]) => v !== undefined && v !== '')
          .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
          .join('&')
      : '';
    return `${this.baseUrl}${path}${qs ? `?${qs}` : ''}`;
  }

  private async send(method: string, url: string, body: unknown, accessToken?: string): Promise<ResponseLike> {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : undefined;
    const timer = controller ? setTimeout(() => controller.abort(), this.timeoutMs) : undefined;
    try {
      return await this.fetchImpl(url, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: controller?.signal,
      });
    } catch (e) {
      throw new ApiError(0, 'network', e instanceof Error ? e.message : 'Network request failed');
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  private static async parse<T>(res: ResponseLike): Promise<T> {
    const text = await res.text();
    let json: unknown = undefined;
    if (text) {
      try {
        json = JSON.parse(text);
      } catch {
        json = undefined;
      }
    }
    if (!res.ok) {
      const err = (json as { error?: { code?: string; message?: string } } | undefined)?.error;
      throw new ApiError(res.status, err?.code ?? `http_${res.status}`, err?.message ?? `Request failed (${res.status})`);
    }
    return json as T;
  }

  /**
   * Refresh with rotation. Single-flight: concurrent 401s share one refresh call, because
   * reusing a rotated refresh token makes the server revoke the whole session.
   */
  refreshTokens(): Promise<AuthTokens> {
    if (!this.refreshInFlight) {
      this.refreshInFlight = (async () => {
        const current = await this.tokens.get();
        if (!current) {
          this.authLost('no_tokens');
          throw new ApiError(401, 'no_session', 'Not paired');
        }
        const res = await this.send('POST', this.buildUrl('/v1/auth/refresh'), { refreshToken: current.refreshToken });
        if (res.status === 400 || res.status === 401 || res.status === 403) {
          await this.tokens.clear();
          this.authLost('refresh_failed');
          await ApiClient.parse(res); // throws ApiError with server code
        }
        const next = await ApiClient.parse<AuthTokens>(res);
        if (!next?.accessToken || !next?.refreshToken) throw new ApiError(502, 'bad_refresh', 'Malformed refresh response');
        await this.tokens.set({ accessToken: next.accessToken, refreshToken: next.refreshToken });
        return next;
      })().finally(() => {
        this.refreshInFlight = null;
      });
    }
    return this.refreshInFlight;
  }

  private authLost(reason: AuthLostReason) {
    this.onAuthLost?.(reason);
  }

  async request<T>(method: string, path: string, body?: unknown, opts: RequestOptions = {}): Promise<T> {
    const url = this.buildUrl(path, opts.query);
    if (opts.auth === false) return ApiClient.parse<T>(await this.send(method, url, body));

    if (this.refreshInFlight) await this.refreshInFlight.catch(() => undefined);
    const tokens = await this.tokens.get();
    if (!tokens) {
      this.authLost('no_tokens');
      throw new ApiError(401, 'no_session', 'Not paired');
    }
    const res = await this.send(method, url, body, tokens.accessToken);
    if (res.status !== 401) return ApiClient.parse<T>(res);

    // 401: if someone already rotated while we were in flight, just retry with the newer token.
    const latest = await this.tokens.get();
    let access: string;
    if (latest && latest.accessToken !== tokens.accessToken) {
      access = latest.accessToken;
    } else {
      access = (await this.refreshTokens()).accessToken;
    }
    return ApiClient.parse<T>(await this.send(method, url, body, access));
  }

  // ---------- endpoints (CONTRACT.md) ----------

  health() {
    return this.request<{ ok: boolean; version?: string }>('GET', '/v1/health', undefined, { auth: false });
  }

  async pair(code: string, deviceName: string, platform: Platform): Promise<PairResponse> {
    const res = await this.request<PairResponse>(
      'POST',
      '/v1/auth/pair',
      { code: code.trim().toUpperCase(), deviceName, platform },
      { auth: false },
    );
    if (!res?.accessToken || !res?.refreshToken) throw new ApiError(502, 'bad_pair', 'Malformed pairing response');
    await this.tokens.set({ accessToken: res.accessToken, refreshToken: res.refreshToken });
    return res;
  }

  async logout(): Promise<void> {
    try {
      await this.request('POST', '/v1/auth/logout', {});
    } finally {
      await this.tokens.clear();
    }
  }

  async sessions(): Promise<Session[]> {
    return unwrap<Session[]>(await this.request('GET', '/v1/sessions'), 'sessions') ?? [];
  }

  revokeSession(id: string) {
    return this.request<unknown>('DELETE', `/v1/sessions/${encodeURIComponent(id)}`);
  }

  sync(since: number, limit = 200) {
    return this.request<SyncResponse>('GET', '/v1/sync', undefined, { query: { since, limit } });
  }

  async events(q: EventQuery = {}): Promise<Event[]> {
    const res = await this.request<unknown>('GET', '/v1/events', undefined, {
      query: { q: q.q, kind: q.kind, severity: q.severity, team: q.team, before: q.before, limit: q.limit },
    });
    return unwrap<Event[]>(res, 'events') ?? [];
  }

  async postMessage(text: string, clientId: string, team?: string): Promise<Message> {
    return unwrap<Message>(await this.request('POST', '/v1/messages', { text, clientId, team }), 'message');
  }

  async messages(since?: string): Promise<Message[]> {
    return unwrap<Message[]>(await this.request('GET', '/v1/messages', undefined, { query: { since } }), 'messages') ?? [];
  }

  async approvals(status?: ApprovalStatus): Promise<Approval[]> {
    return unwrap<Approval[]>(await this.request('GET', '/v1/approvals', undefined, { query: { status } }), 'approvals') ?? [];
  }

  async approval(id: string): Promise<Approval> {
    return unwrap<Approval>(await this.request('GET', `/v1/approvals/${encodeURIComponent(id)}`), 'approval');
  }

  async decide(id: string, req: DecisionRequest): Promise<Approval> {
    return unwrap<Approval>(await this.request('POST', `/v1/approvals/${encodeURIComponent(id)}/decision`, req), 'approval');
  }

  async agents(): Promise<Agent[]> {
    return unwrap<Agent[]>(await this.request('GET', '/v1/agents'), 'agents') ?? [];
  }

  async setAgentEnabled(id: string, enabled: boolean): Promise<Agent> {
    return unwrap<Agent>(await this.request('PATCH', `/v1/agents/${encodeURIComponent(id)}`, { enabled }), 'agent');
  }

  async control(): Promise<Control> {
    return unwrap<Control>(await this.request('GET', '/v1/control'), 'control');
  }

  async pause(reason: string): Promise<Control> {
    return unwrap<Control>(await this.request('POST', '/v1/control/pause', { reason }), 'control');
  }

  async resume(): Promise<Control> {
    return unwrap<Control>(await this.request('POST', '/v1/control/resume', {}), 'control');
  }

  registerPush(expoPushToken: string, platform: Platform) {
    return this.request<unknown>('POST', '/v1/push/register', { expoPushToken, platform });
  }

  exportHistory() {
    return this.request<unknown>('GET', '/v1/export');
  }
}
