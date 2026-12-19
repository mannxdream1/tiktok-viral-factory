import { ApiClient, type FetchLike, type TokenStore } from '../api/client';
import { MockServer } from '../api/mockServer';
import type { AuthTokens } from '../api/types';
import type { KV } from '../sync/outbox';

export class MemoryTokens implements TokenStore {
  value: AuthTokens | null = null;
  async get() {
    return this.value;
  }
  async set(t: AuthTokens) {
    this.value = t;
  }
  async clear() {
    this.value = null;
  }
}

export class MemoryKV implements KV {
  data = new Map<string, string>();
  async getItem(k: string) {
    return this.data.get(k) ?? null;
  }
  async setItem(k: string, v: string) {
    this.data.set(k, v);
  }
  async removeItem(k: string) {
    this.data.delete(k);
  }
}

export async function pairedClient(opts: { server?: MockServer; fetch?: FetchLike; onAuthLost?: () => void } = {}) {
  const server = opts.server ?? new MockServer();
  const tokens = new MemoryTokens();
  const client = new ApiClient({ baseUrl: 'https://cc.example.test', tokens, fetch: opts.fetch ?? server.fetch, onAuthLost: opts.onAuthLost });
  await client.pair('ABCD1234', 'Test phone', 'ios');
  return { server, tokens, client };
}
