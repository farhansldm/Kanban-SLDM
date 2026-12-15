import { expect, it, vi } from 'vitest';
import { createTestWorkspace, TEST_ORIGIN } from '../helpers/test-harness.js';
import { sanitizeReturnToPath } from '../../src/server/auth/google-oidc.js';

it('keeps unconfigured workspaces empty and login helpers unavailable by default', async () => {
  for (const environment of ['development', 'staging', 'production', 'unknown', '']) {
    const ws = await createTestWorkspace({
      seedPilot: false,
      envOverrides: { ENVIRONMENT: environment, BOOTSTRAP_ADMIN_EMAIL: '' },
    });
    try {
      const agent = ws.createSessionAgent();
      const config = await agent.get('/auth/config');
      expect(config.body.devAuthEnabled).toBe(false);
      expect(config.body).not.toHaveProperty('devDirectory');
      expect((await agent.loginAs('admin@example.test')).status).toBe(404);
      expect(ws.db.sqlite.prepare('SELECT count(*) AS n FROM people').get().n).toBe(0);
    } finally {
      ws.close();
    }
  }
});

it('binds Google sign-in to the initiating browser and consumes state once', async () => {
  const ws = await createTestWorkspace({
    envOverrides: { GOOGLE_CLIENT_ID: 'test-client', GOOGLE_CLIENT_SECRET: 'test-secret' },
  });
  const exchange = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(null, { status: 400 }));
  try {
    const start = await ws.app.request(TEST_ORIGIN + '/auth/google/login');
    const state = new URL(start.headers.get('location')).searchParams.get('state');
    const cookie = start.headers.get('set-cookie').split(';')[0];
    const callback = TEST_ORIGIN + '/auth/callback?code=test&state=' + state;
    const rejected = await ws.app.request(callback);
    expect(rejected.headers.get('location')).toContain('OAUTH_STATE_INVALID');
    expect(exchange).not.toHaveBeenCalled();
    await ws.app.request(callback, { headers: { cookie } });
    await ws.app.request(callback, { headers: { cookie } });
    expect(exchange).toHaveBeenCalledTimes(1);
    expect(sanitizeReturnToPath('/projects?area=Websites')).toBe('/projects?area=Websites');
    expect(sanitizeReturnToPath('/auth/google/login')).toBe('/');
  } finally {
    exchange.mockRestore();
    ws.close();
  }
});

it('keeps one card and one event when two creates arrive together', async () => {
  const ws = await createTestWorkspace();
  try {
    const agent = ws.createSessionAgent();
    await agent.loginAs('alex@example.test');
    const body = { id: 'tsk_concurrent', projectId: 'prj_shopify_refresh', title: 'Shared save' };
    const responses = await Promise.all([agent.post('/api/tasks', body), agent.post('/api/tasks', body)]);
    expect(responses.map(r => r.status).sort()).toEqual([200, 201]);
    const detail = await agent.get('/api/tasks/' + body.id);
    expect(detail.body.task.events).toHaveLength(1);
    expect(detail.headers.get('cache-control')).toContain('no-store');
    expect((await agent.post('/api/tasks', { ...body, isBlocked: 'false' })).status).toBe(422);
  } finally {
    ws.close();
  }
});

it('rejects stale offboarding and preserves archived assignments', async () => {
  const ws = await createTestWorkspace();
  try {
    const sql = ws.db.sqlite;
    expect(() => sql.prepare("UPDATE people SET status = 'inactive' WHERE id = 'per_maya_web'").run())
      .toThrow(/OPEN_WORK_CHANGED/);
    sql.prepare("UPDATE projects SET archived_at = '2026-01-01' WHERE archived_at IS NULL").run();
    sql.prepare("UPDATE people SET status = 'inactive' WHERE id = 'per_maya_web'").run();
    expect(() => sql.prepare("UPDATE projects SET archived_at = NULL WHERE id = 'prj_shopify_refresh'").run())
      .toThrow(/RESTORE_OWNER_INACTIVE/);
  } finally {
    ws.close();
  }
});

it('pages only the requested column and keeps authenticated data out of caches', async () => {
  const ws = await createTestWorkspace();
  try {
    const agent = ws.createSessionAgent();
    expect((await agent.get('/auth/config')).headers.get('cache-control')).toContain('private');
    await agent.loginAs('alex@example.test');
    const first = await agent.get('/api/tasks?limit=1&view=all');
    expect(first.headers.get('cache-control')).toContain('no-store');
    const pending = first.body.columns.pending;
    expect(pending.hasMore).toBe(true);
    const page = await agent.get('/api/tasks?limit=1&view=all&column=pending&cursorPending=' +
      encodeURIComponent(pending.nextCursor));
    expect(Object.keys(page.body.columns)).toEqual(['pending']);
    expect(page.body.columns.pending.items[0].id).not.toBe(pending.items[0].id);
    expect(page.body.columns.pending.totalCount).toBe(pending.totalCount);
    expect((await agent.get('/api/tasks?column=unknown')).status).toBe(422);
    expect((await agent.get('/api/tasks?q=%25%25%25')).body.totalMatchingCards).toBe(0);
  } finally {
    ws.close();
  }
});
