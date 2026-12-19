import { MockServer } from '../api/mockServer';
import { EMPTY_CACHE, mergeMessages, mergeSync, sortApprovals } from '../sync/merge';
import { pairedClient } from './helpers';

describe('sync cursor merge', () => {
  it('advances the cursor and only pulls new events afterwards', async () => {
    const { server, client } = await pairedClient();
    let cache = mergeSync(EMPTY_CACHE, await client.sync(0));
    const first = cache.cursor;
    expect(first).toBe(server.state.seq);
    expect(cache.agents).toHaveLength(28);

    await client.postMessage('new instruction', 'cid-1');
    const page = await client.sync(cache.cursor);
    expect(page.events.every((e) => e.seq > first)).toBe(true);
    cache = mergeSync(cache, page);
    expect(cache.cursor).toBeGreaterThan(first);
    expect(cache.messages.some((m) => m.clientId === 'cid-1')).toBe(true);
  });

  it('is idempotent and never moves the cursor backwards', async () => {
    const server = new MockServer();
    const { client } = await pairedClient({ server });
    const page = await client.sync(0);
    const once = mergeSync(EMPTY_CACHE, page);
    const twice = mergeSync(once, page);
    expect(twice.events).toHaveLength(once.events.length);
    expect(twice.cursor).toBe(once.cursor);
    const stale = mergeSync(twice, { events: [], cursor: 1 });
    expect(stale.cursor).toBe(once.cursor);
    // events stay sorted by seq
    const seqs = twice.events.map((e) => e.seq);
    expect([...seqs].sort((a, b) => a - b)).toEqual(seqs);
  });

  it('replaces changed approvals by id', () => {
    const base = mergeSync(EMPTY_CACHE, { approvals: [{ id: 'a', status: 'pending' } as never], cursor: 3 });
    const next = mergeSync(base, { approvals: [{ id: 'a', status: 'approved' } as never], cursor: 4 });
    expect(next.approvals).toHaveLength(1);
    expect(next.approvals[0].status).toBe('approved');
  });

  it('dedupes messages by clientId when the server echo has a new id', () => {
    const local = [{ id: 'local-1', ts: '2026-01-01T00:00:00Z', from: 'owner', text: 'hi', clientId: 'k' }];
    const merged = mergeMessages(local, [{ id: 'msg_9', ts: '2026-01-01T00:00:01Z', from: 'owner', text: 'hi', clientId: 'k' }]);
    expect(merged).toHaveLength(1);
    expect(merged[0].id).toBe('msg_9');
  });

  it('sorts pending approvals first', () => {
    const sorted = sortApprovals(new MockServer().state.approvals);
    expect(sorted[0].status).toBe('pending');
    expect(sorted[1].status).toBe('pending');
    expect(sorted[2].status).not.toBe('pending');
  });
});
