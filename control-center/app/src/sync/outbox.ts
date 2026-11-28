import { ApiError, type ApiClient } from '../api/client';
import type { Approval, Decision, Message } from '../api/types';

/** AsyncStorage-compatible key/value store. */
export interface KV {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

interface Base {
  clientId: string; // idempotency key; never changes across retries
  createdAt: string;
  attempts: number;
  lastError?: string;
}
export interface MessageItem extends Base {
  kind: 'message';
  text: string;
  team?: string;
}
export interface DecisionItem extends Base {
  kind: 'decision';
  approvalId: string;
  decision: Decision;
  note?: string;
  confirmHighRisk?: boolean;
}
export type OutboxItem = MessageItem | DecisionItem;
export type NewOutboxItem = Omit<MessageItem, 'attempts' | 'createdAt'> | Omit<DecisionItem, 'attempts' | 'createdAt'>;

export interface ReplayHandlers {
  onSent?: (item: OutboxItem, result: Message | Approval) => void;
  /** Permanently rejected by the server (4xx other than 401/429): dropped from the queue. */
  onRejected?: (item: OutboxItem, error: ApiError) => void;
}

export interface ReplayResult {
  sent: number;
  rejected: number;
  remaining: number;
}

/**
 * Persistent FIFO of writes made while offline (chat messages and approval decisions).
 * Each item keeps its clientId forever, so replays are idempotent on the server.
 */
export class Outbox {
  private items: OutboxItem[] = [];
  private loaded = false;
  private running: Promise<ReplayResult> | null = null;
  private listeners = new Set<() => void>();

  constructor(
    private readonly kv: KV,
    private readonly key = 'mx.outbox.v1',
  ) {}

  async load(): Promise<OutboxItem[]> {
    if (!this.loaded) {
      try {
        const raw = await this.kv.getItem(this.key);
        const parsed = raw ? (JSON.parse(raw) as OutboxItem[]) : [];
        // Keep anything added before load finished.
        const known = new Set(parsed.map((i) => i.clientId));
        this.items = [...parsed, ...this.items.filter((i) => !known.has(i.clientId))];
      } catch {
        this.items = [];
      }
      this.loaded = true;
    }
    return this.list();
  }

  list(): OutboxItem[] {
    return [...this.items];
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private async persist() {
    await this.kv.setItem(this.key, JSON.stringify(this.items));
    this.listeners.forEach((l) => l());
  }

  async add(item: NewOutboxItem, now = new Date()): Promise<OutboxItem> {
    await this.load();
    const existing = this.items.find((i) => i.clientId === item.clientId);
    if (existing) return existing;
    const full = { ...item, attempts: 0, createdAt: now.toISOString() } as OutboxItem;
    this.items.push(full);
    await this.persist();
    return full;
  }

  async clear() {
    this.items = [];
    await this.kv.removeItem(this.key);
    this.listeners.forEach((l) => l());
  }

  /** Send queued items in order. Stops at the first retryable failure (still offline, 5xx, 429). */
  replay(client: ApiClient, handlers: ReplayHandlers = {}): Promise<ReplayResult> {
    if (!this.running) {
      this.running = this.doReplay(client, handlers).finally(() => {
        this.running = null;
      });
    }
    return this.running;
  }

  private async doReplay(client: ApiClient, h: ReplayHandlers): Promise<ReplayResult> {
    await this.load();
    let sent = 0;
    let rejected = 0;
    while (this.items.length) {
      const item = this.items[0];
      item.attempts += 1;
      try {
        const result =
          item.kind === 'message'
            ? await client.postMessage(item.text, item.clientId, item.team)
            : await client.decide(item.approvalId, {
                decision: item.decision,
                note: item.note,
                confirmHighRisk: item.confirmHighRisk,
                clientId: item.clientId,
              });
        this.items.shift();
        sent++;
        await this.persist();
        h.onSent?.(item, result);
      } catch (e) {
        const err = e instanceof ApiError ? e : new ApiError(0, 'network', String(e));
        if (err.isRetryable || err.status === 401) {
          item.lastError = err.message;
          await this.persist();
          break;
        }
        this.items.shift();
        rejected++;
        await this.persist();
        h.onRejected?.(item, err);
      }
    }
    return { sent, rejected, remaining: this.items.length };
  }
}
