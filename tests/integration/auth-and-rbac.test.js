/**
 * SLDM Kanban — Blueprint Section 6 Acceptance Tests: Access, Auth & RBAC
 */

import { afterEach, describe, expect, it } from 'vitest';
import { ERROR_CODES } from '../../src/shared/errors.js';
import { createTestWorkspace } from '../helpers/test-harness.js';

describe('Access model, invitation binding, session revocation & RBAC', () => {
  let ws;

  afterEach(() => {
    if (ws) ws.close();
  });

  it('allows a pending invited email to activate once and bind its provider identity', async () => {
    ws = await createTestWorkspace({ seedPilot: true });
    const samAgent = ws.createSessionAgent();

    // Before first sign-in, Sam is pending with no provider_subject
    const before = await ws.db
      .prepare('SELECT status, provider_subject FROM people WHERE email = ?')
      .bind('sam@example.test')
      .first();
    expect(before.status).toBe('pending');
    expect(before.provider_subject).toBeNull();

    // First verified login claims the invitation and flips status -> active
    const loginRes = await samAgent.loginAs('sam@example.test');
    expect(loginRes.status).toBe(200);
    expect(loginRes.body.user.status).toBe('active');
    expect(loginRes.body.user.role).toBe('member');

    const after = await ws.db
      .prepare('SELECT status, provider_subject, activated_at FROM people WHERE email = ?')
      .bind('sam@example.test')
      .first();
    expect(after.status).toBe('active');
    expect(after.provider_subject).toBe('dev-sub-sam@example.test');
    expect(after.activated_at).toBeTruthy();

    // Raw cookie token is NEVER stored in sessions — only a 64-char SHA-256 hex digest
    const rawCookie = samAgent.getSessionCookie();
    const storedSession = await ws.db
      .prepare('SELECT token_digest FROM sessions WHERE person_id = ?')
      .bind(loginRes.body.user.id)
      .first();
    expect(storedSession.token_digest).toHaveLength(64);
    expect(storedSession.token_digest).not.toBe(rawCookie);

    // Subsequent sign-in resolves cleanly by the bound provider identity
    const secondLogin = await samAgent.loginAs('sam@example.test');
    expect(secondLogin.status).toBe(200);
    expect(secondLogin.body.user.id).toBe(loginRes.body.user.id);
  });

  it('denies sign-in for uninvited accounts and already-deactivated accounts', async () => {
    ws = await createTestWorkspace({ seedPilot: true });
    const outsider = ws.createSessionAgent();

    const uninvitedRes = await outsider.loginAs('stranger@agency.com');
    expect(uninvitedRes.status).toBe(403);
    expect(uninvitedRes.body.error.code).toBe(ERROR_CODES.UNINVITED_ACCOUNT);

    const inactiveRes = await outsider.loginAs('casey@example.test');
    expect(inactiveRes.status).toBe(403);
    expect(inactiveRes.body.error.code).toBe(ERROR_CODES.INACTIVE_ACCOUNT);
  });

  it('denies Member attempts to perform Admin-only project or people writes', async () => {
    ws = await createTestWorkspace({ seedPilot: true });
    const memberAgent = ws.createSessionAgent();
    await memberAgent.loginAs('maya@example.test');

    const createProjRes = await memberAgent.post('/api/projects', {
      title: 'Unauthorized Project',
      area: 'Websites',
      labels: ['Shopify'],
    });
    expect(createProjRes.status).toBe(403);
    expect(createProjRes.body.error.code).toBe(ERROR_CODES.FORBIDDEN);

    const inviteRes = await memberAgent.post('/api/people', {
      email: 'newhire@example.test',
      displayName: 'New Hire',
      role: 'member',
    });
    expect(inviteRes.status).toBe(403);
    expect(inviteRes.body.error.code).toBe(ERROR_CODES.FORBIDDEN);

    const archiveRes = await memberAgent.patch('/api/projects/prj_shopify_refresh', {
      archived: true,
    });
    expect(archiveRes.status).toBe(403);
    expect(archiveRes.body.error.code).toBe(ERROR_CODES.FORBIDDEN);
  });

  it('immediately revokes an active session when an Admin deactivates that member', async () => {
    ws = await createTestWorkspace({ seedPilot: true });
    const adminAgent = ws.createSessionAgent();
    const samAgent = ws.createSessionAgent();

    await adminAgent.loginAs('alex@example.test');
    const samLogin = await samAgent.loginAs('sam@example.test');
    expect(samLogin.status).toBe(200);

    // Sam has an active session and can read /api/me
    const meBefore = await samAgent.get('/api/me');
    expect(meBefore.status).toBe(200);

    // Admin deactivates Sam (Sam owns 0 open tasks)
    const deactivateRes = await adminAgent.patch(`/api/people/${samLogin.body.user.id}`, {
      status: 'inactive',
    });
    expect(deactivateRes.status).toBe(200);
    expect(deactivateRes.body.person.status).toBe('inactive');

    // Sam's existing browser session immediately loses access on the very next request
    const meAfter = await samAgent.get('/api/me');
    expect(meAfter.status).toBe(401);
    expect(meAfter.body.error.code).toBe(ERROR_CODES.UNAUTHORIZED);
    expect(meAfter.headers.get('set-cookie')).toContain('Max-Age=0');
    expect((await samAgent.loginAs('sam@example.test')).status).toBe(403);
  });

  it('protects the last active Admin from being demoted or deactivated', async () => {
    ws = await createTestWorkspace({ seedPilot: true });
    const adminAgent = ws.createSessionAgent();
    const adminLogin = await adminAgent.loginAs('alex@example.test');
    const alexId = adminLogin.body.user.id;

    const demoteRes = await adminAgent.patch(`/api/people/${alexId}`, {
      role: 'member',
    });
    expect(demoteRes.status).toBe(409);
    expect(demoteRes.body.error.code).toBe(ERROR_CODES.LAST_ADMIN_PROTECTED);

    const deactivateRes = await adminAgent.patch(`/api/people/${alexId}`, {
      status: 'inactive',
    });
    expect(deactivateRes.status).toBe(409);
    expect(deactivateRes.body.error.code).toBe(ERROR_CODES.LAST_ADMIN_PROTECTED);
  });

  it('enforces CSRF & custom header checks and locks out dev-login in production', async () => {
    ws = await createTestWorkspace({ seedPilot: true });
    const memberAgent = ws.createSessionAgent();
    await memberAgent.loginAs('maya@example.test');

    // Attempt mutating call without CSRF / X-Requested-With headers
    const csrfFail = await memberAgent.post(
      '/api/tasks',
      {
        id: 'tsk_csrf_probe_1234',
        projectId: 'prj_shopify_refresh',
        title: 'CSRF attempt',
      },
      { skipCsrf: true }
    );
    expect(csrfFail.status).toBe(403);
    expect(csrfFail.body.error.code).toBe(ERROR_CODES.CSRF_INVALID);

    // Production workspace strictly disables /auth/dev-login even if ENABLE_DEV_AUTH='true'
    const prodWs = await createTestWorkspace({
      seedPilot: true,
      envOverrides: { ENVIRONMENT: 'production', ENABLE_DEV_AUTH: 'true' },
    });
    try {
      const prodAgent = prodWs.createSessionAgent();
      const devLoginAttempt = await prodAgent.loginAs('alex@example.test');
      expect(devLoginAttempt.status).toBe(404);
    } finally {
      prodWs.close();
    }
  });
});
