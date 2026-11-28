import type { Agent, Approval, Control, Event, Message, SyncResponse } from '../api/types';

export interface CacheState {
  cursor: number;
  events: Event[]; // ascending by seq
  approvals: Approval[];
  messages: Message[]; // ascending by ts
  agents: Agent[];
  control: Control;
  syncedAt?: string;
}

export const EMPTY_CACHE: CacheState = { cursor: 0, events: [], approvals: [], messages: [], agents: [], control: { paused: false } };

/** How many events we keep locally; older history is fetched on demand from /v1/events. */
export const MAX_CACHED_EVENTS = 1000;

/**
 * Merge one /v1/sync page into the cache. Pure and idempotent: applying the same page twice
 * gives the same result, so a retried sync never duplicates anything.
 */
export function mergeSync(cache: CacheState, page: Partial<SyncResponse>, now: Date = new Date()): CacheState {
  const byId = new Map(cache.events.map((e) => [e.id, e]));
  for (const e of page.events ?? []) byId.set(e.id, e);
  const events = [...byId.values()].sort((a, b) => a.seq - b.seq).slice(-MAX_CACHED_EVENTS);

  const approvals = new Map(cache.approvals.map((a) => [a.id, a]));
  for (const a of page.approvals ?? []) approvals.set(a.id, a);

  const messages = mergeMessages(cache.messages, page.messages ?? []);

  const pageCursor = typeof page.cursor === 'number' ? page.cursor : 0;
  const maxSeq = events.length ? events[events.length - 1].seq : 0;
  return {
    cursor: Math.max(cache.cursor, pageCursor, maxSeq),
    events,
    approvals: [...approvals.values()],
    messages,
    agents: page.agents && page.agents.length ? page.agents : cache.agents,
    control: page.control ?? cache.control,
    syncedAt: now.toISOString(),
  };
}

/** Merge by id, and by clientId so a server echo replaces the same message we already hold. */
export function mergeMessages(existing: Message[], incoming: Message[]): Message[] {
  const out = new Map<string, Message>();
  const keyOf = (m: Message) => (m.clientId ? `c:${m.clientId}` : `i:${m.id}`);
  const idToKey = new Map<string, string>();
  for (const m of existing) {
    out.set(keyOf(m), m);
    idToKey.set(m.id, keyOf(m));
  }
  for (const m of incoming) {
    const prev = idToKey.get(m.id);
    if (prev && prev !== keyOf(m)) out.delete(prev);
    out.set(keyOf(m), m);
    idToKey.set(m.id, keyOf(m));
  }
  return [...out.values()].sort((a, b) => a.ts.localeCompare(b.ts));
}

/** Pending approvals first (soonest expiry first), then the rest newest first. */
export function sortApprovals(list: Approval[]): Approval[] {
  return [...list].sort((a, b) => {
    const ap = a.status === 'pending' ? 0 : 1;
    const bp = b.status === 'pending' ? 0 : 1;
    if (ap !== bp) return ap - bp;
    if (ap === 0) return (a.expiresAt ?? '9').localeCompare(b.expiresAt ?? '9');
    return b.createdAt.localeCompare(a.createdAt);
  });
}
