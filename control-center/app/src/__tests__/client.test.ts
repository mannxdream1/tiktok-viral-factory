import { ApiClient, ApiError, normalizeBaseUrl, type FetchLike } from '../api/client';
import { MockServer } from '../api/mockServer';
import { MemoryTokens, pairedClient } from './helpers';

describe('ApiClient auth', () => {
  it('pairs and stores both tokens', async () => {
    const { tokens } = await pairedClient();
    expect(tokens.value?.accessToken).toMatch(/^mock\./);
    expect(tokens.value?.refreshToken).toBeTruthy();
  });

  it('on 401 refreshes once, rotates the refresh token and retries the request', async () => {
    const { server, tokens, client } = await pairedClient();
    const before = { ...tokens.value! };
    server.expireAccessTokens();
    const control = await client.control();
    expect(control.paused).toBe(false);
    expect(server.calls['POST /v1/auth/refresh']).toBe(1);
    expect(server.calls['GET /v1/control']).toBe(2); // first 401, then retried
    expect(tokens.value!.refreshToken).not.toBe(before.refreshToken);
    expect(tokens.value!.accessToken).not.toBe(before.accessToken);
  });

  it('shares one refresh between concurrent 401s (no refresh-token reuse)', async () => {
    const { server, client } = await pairedClient();
    server.expireAccessTokens();
    const [a, b, c] = await Promise.all([client.control(), client.agents(), client.approvals()]);
    expect(a.paused).toBe(false);
    expect(b).toHaveLength(28);
    expect(c.length).toBeGreaterThan(0);
    expect(server.calls['POST /v1/auth/refresh']).toBe(1);
  });

  it('server detects reuse of an old refresh token and revokes the session', async () => {
    const { server, tokens, client } = await pairedClient();
    const stolen = tokens.value!.refreshToken;
    await client.refreshTokens(); // legit rotation
    const res = await server.fetch('https://cc.example.test/v1/auth/refresh', { method: 'POST', body: JSON.stringify({ refreshToken: stolen }) });
    expect(res.status).toBe(401);
    // The legit client's session is now revoked too: its next refresh fails.
    server.expireAccessTokens();
    await expect(client.control()).rejects.toMatchObject({ status: 401 });
  });

  it('on refresh failure clears tokens and reports auth lost (app returns to pairing)', async () => {
    const onAuthLost = jest.fn();
    const { server, tokens, client } = await pairedClient({ onAuthLost });
    // Revoke the session server-side, then let the access token expire.
    server.state.sessions.forEach((s) => (s.revoked = true));
    await expect(client.control()).rejects.toBeInstanceOf(ApiError);
    expect(onAuthLost).toHaveBeenCalledWith('refresh_failed');
    expect(tokens.value).toBeNull();
  });

  it('does not log out when the refresh fails only because the network is down', async () => {
    const onAuthLost = jest.fn();
    const { server, tokens, client } = await pairedClient({ onAuthLost });
    server.expireAccessTokens();
    let n = 0;
    const flaky: FetchLike = async (url, init) => {
      if (url.includes('/auth/refresh') && n++ === 0) throw new TypeError('Network request failed');
      return server.fetch(url, init);
    };
    const c2 = new ApiClient({ baseUrl: client.baseUrl, tokens, fetch: flaky, onAuthLost });
    await expect(c2.control()).rejects.toMatchObject({ status: 0, isNetwork: true });
    expect(onAuthLost).not.toHaveBeenCalled();
    expect(tokens.value).not.toBeNull();
    await expect(c2.control()).resolves.toMatchObject({ paused: false });
  });

  it('maps contract error bodies to ApiError', async () => {
    const tokens = new MemoryTokens();
    const client = new ApiClient({ baseUrl: 'https://x.test', tokens, fetch: new MockServer().fetch });
    await expect(client.pair('bad', 'p', 'ios')).rejects.toMatchObject({ status: 400, code: 'invalid_code' });
  });

  it('normalizes server URLs', () => {
    expect(normalizeBaseUrl(' cc.example.com/ ')).toBe('https://cc.example.com');
    expect(normalizeBaseUrl('http://10.0.0.2:8787/v1/')).toBe('http://10.0.0.2:8787');
  });
});
