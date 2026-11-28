import type { FetchLike } from '../api/client';
import { MockServer } from '../api/mockServer';
import { Outbox } from '../sync/outbox';
import { MemoryKV, pairedClient } from './helpers';

describe('Outbox (offline queue)', () => {
  it('queues while offline, persists, and replays in order on reconnect', async () => {
    const { server, client } = await pairedClient();
    const kv = new MemoryKV();
    const box = new Outbox(kv);
    server.online = false;
    await box.add({ kind: 'message', clientId: 'c-1', text: 'first' });
    await box.add({ kind: 'message', clientId: 'c-2', text: 'second' });
    let r = await box.replay(client);
    expect(r).toEqual({ sent: 0, rejected: 0, remaining: 2 });

    // Survives an app restart.
    const box2 = new Outbox(kv);
    expect((await box2.load()).map((i) => i.clientId)).toEqual(['c-1', 'c-2']);

    server.online = true;
    r = await box2.replay(client);
    expect(r).toEqual({ sent: 2, rejected: 0, remaining: 0 });
    const texts = server.state.messages.filter((m) => m.from === 'owner').map((m) => m.text);
    expect(texts.slice(-2)).toEqual(['first', 'second']);
  });

  it('is idempotent: a lost response is replayed with the same clientId and creates one message', async () => {
    const server = new MockServer();
    let dropNextResponse = true;
    const lossy: FetchLike = async (url, init) => {
      const res = await server.fetch(url, init);
      if (url.endsWith('/v1/messages') && init.method === 'POST' && dropNextResponse) {
        dropNextResponse = false;
        throw new TypeError('connection reset'); // server got it, client never saw the reply
      }
      return res;
    };
    const { client } = await pairedClient({ server, fetch: lossy });
    const box = new Outbox(new MemoryKV());
    await box.add({ kind: 'message', clientId: 'same-key', text: 'hello once' });
    expect((await box.replay(client)).remaining).toBe(1);
    expect((await box.replay(client)).sent).toBe(1);
    expect(server.state.messages.filter((m) => m.clientId === 'same-key')).toHaveLength(1);
    expect(server.calls['POST /v1/messages']).toBe(2);
  });

  it('replays decisions idempotently and drops ones the server permanently rejects', async () => {
    const { server, client } = await pairedClient();
    const box = new Outbox(new MemoryKV());
    const rejected = jest.fn();
    await box.add({ kind: 'decision', clientId: 'd-1', approvalId: 'apr_02DEPBUMP', decision: 'approve' });
    await box.add({ kind: 'decision', clientId: 'd-1', approvalId: 'apr_02DEPBUMP', decision: 'approve' }); // duplicate tap
    await box.add({ kind: 'decision', clientId: 'd-2', approvalId: 'apr_04CONFIG', decision: 'approve' }); // already rejected -> 409
    expect(box.list()).toHaveLength(2);
    const r = await box.replay(client, { onRejected: rejected });
    expect(r).toEqual({ sent: 1, rejected: 1, remaining: 0 });
    expect(rejected).toHaveBeenCalledTimes(1);
    expect(server.state.approvals.find((a) => a.id === 'apr_02DEPBUMP')!.status).toBe('approved');

    // Replaying the same clientId again returns the stored result instead of a 409.
    const again = await client.decide('apr_02DEPBUMP', { decision: 'approve', clientId: 'd-1' });
    expect(again.status).toBe('approved');
  });

  it('does not run two replays at once', async () => {
    const { server, client } = await pairedClient();
    const box = new Outbox(new MemoryKV());
    await box.add({ kind: 'message', clientId: 'x', text: 'one' });
    const [a, b] = await Promise.all([box.replay(client), box.replay(client)]);
    expect(a).toBe(b);
    expect(server.calls['POST /v1/messages']).toBe(1);
  });
});
