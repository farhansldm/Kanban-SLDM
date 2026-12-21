import { expect, it, vi } from 'vitest';
import { generateKeyPair, SignJWT } from 'jose';
import { createTestWorkspace, TEST_ORIGIN } from '../helpers/test-harness.js';

// Use a local signing key. Keep signature, audience, issuer and claim checks real.
const keys = vi.hoisted(() => ({}));
vi.mock('jose', async importOriginal => ({
  ...await importOriginal(),
  createRemoteJWKSet: () => async () => keys.publicKey,
}));

it('accepts a signed administrator identity and rejects unverified, wrong-domain and uninvited accounts', async () => {
  const ws = await createTestWorkspace({ seedPilot: false, envOverrides: {
    GOOGLE_ALLOWED_HD: 'example.test', GOOGLE_CLIENT_ID: 'test-app', GOOGLE_CLIENT_SECRET: 'local-only',
    ENABLE_DEV_AUTH: 'false',
  } });
  const pair = await generateKeyPair('RS256');
  keys.publicKey = pair.publicKey;
  const exchange = vi.spyOn(globalThis, 'fetch');
  try {
    const login = async fields => {
      const start = await ws.app.request(TEST_ORIGIN + '/auth/google/login');
      const state = new URL(start.headers.get('location')).searchParams.get('state');
      const cookie = start.headers.get('set-cookie').split(';')[0];
      const token = await new SignJWT({ email: 'alex@example.test', hd: 'example.test',
        email_verified: true, sub: 'owner', ...fields })
        .setProtectedHeader({ alg: 'RS256' }).setIssuer('https://accounts.google.com')
        .setAudience('test-app').setIssuedAt().setExpirationTime('2m').sign(pair.privateKey);
      exchange.mockResolvedValueOnce(Response.json({ id_token: token }));
      return ws.app.request(TEST_ORIGIN + '/auth/callback?code=test&state=' + state, { headers: { cookie } });
    };
    for (const fields of [{ email_verified: false }, { hd: 'other.test' },
      { email: 'unknown@example.test', sub: 'other' }]) {
      const denied = await login(fields);
      expect(denied.headers.get('location')).toContain('authError=');
      expect(denied.headers.get('set-cookie')).not.toContain('sldm_session=');
    }
    const accepted = await login({});
    expect(accepted.headers.get('location')).toBe('/');
    const session = accepted.headers.getSetCookie().find(value => value.startsWith('sldm_session='));
    expect(session).toMatch(/HttpOnly/i);
    const me = await ws.app.request(TEST_ORIGIN + '/api/me', { headers: { cookie: session.split(';')[0] } });
    expect(me.status).toBe(200);
    expect(ws.db.sqlite.prepare('SELECT role, status FROM people').all()).toEqual([{ role: 'admin', status: 'active' }]);
  } finally {
    exchange.mockRestore();
    ws.close();
  }
});

it('limits repeated sign-in starts and resets the window', async () => {
  const ws = await createTestWorkspace({ seedPilot: false });
  const now = vi.spyOn(Date, 'now').mockReturnValue(120000);
  try {
    const start = () => ws.app.request(TEST_ORIGIN + '/auth/google/login');
    for (let i = 0; i < 60; i++) await start();
    const busy = await start();
    expect(busy.status).toBe(429);
    expect(busy.headers.get('retry-after')).toBe('60');
    now.mockReturnValue(180000);
    expect((await start()).status).not.toBe(429);
  } finally { now.mockRestore(); ws.close(); }
});
