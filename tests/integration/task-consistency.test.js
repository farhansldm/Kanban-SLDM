/**
 * SLDM Kanban — Blueprint Section 6 Acceptance Tests: Concurrency, Idempotency & Security
 */

import { afterEach, describe, expect, it } from 'vitest';
import { ERROR_CODES } from '../../src/shared/errors.js';
import { createTestWorkspace } from '../helpers/test-harness.js';

describe('Task optimistic concurrency, atomic audit events & idempotent creates', () => {
  let ws;

  afterEach(() => {
    if (ws) ws.close();
  });

  it('prevents stale concurrent overwrites and writes zero phantom task_events on conflict', async () => {
    ws = await createTestWorkspace({ seedPilot: true });
    const mayaAgent = ws.createSessionAgent();
    const alexAgent = ws.createSessionAgent();

    await mayaAgent.loginAs('maya@example.test');
    await alexAgent.loginAs('alex@example.test');

    // Both Maya and Alex open the same task at version 1
    const initialDetail = await mayaAgent.get('/api/tasks/tsk_shopify_pdp_layout');
    expect(initialDetail.status).toBe(200);
    expect(initialDetail.body.task.version).toBe(1);
    const initialEventsCount = initialDetail.body.task.events.length;

    // Maya saves first (moves status to Done -> bumps version 1 -> 2, adds 1 status_changed event)
    const mayaSave = await mayaAgent.patch('/api/tasks/tsk_shopify_pdp_layout', {
      version: 1,
      status: 'done',
    });
    expect(mayaSave.status).toBe(200);
    expect(mayaSave.body.task.version).toBe(2);
    expect(mayaSave.body.task.completedAt).toBeTruthy();
    expect(mayaSave.body.task.events).toHaveLength(initialEventsCount + 1);

    // Alex submits a stale edit still referencing version 1 (attempting to change status & title)
    const alexStaleSave = await alexAgent.patch('/api/tasks/tsk_shopify_pdp_layout', {
      version: 1,
      title: 'Stale title should not overwrite',
      status: 'pending',
    });
    expect(alexStaleSave.status).toBe(409);
    expect(alexStaleSave.body.error.code).toBe(ERROR_CODES.VERSION_CONFLICT);
    expect(alexStaleSave.body.error.details.current.version).toBe(2);
    expect(alexStaleSave.body.error.details.current.status).toBe('done');

    // Verify DB has neither the stale title nor any phantom task_events row!
    const verifyDetail = await alexAgent.get('/api/tasks/tsk_shopify_pdp_layout');
    expect(verifyDetail.body.task.version).toBe(2);
    expect(verifyDetail.body.task.title).not.toBe('Stale title should not overwrite');
    expect(verifyDetail.body.task.events).toHaveLength(initialEventsCount + 1);

    // Alex reapplies his title edit onto version 2 -> succeeds cleanly (version 2 -> 3)
    const alexReapply = await alexAgent.patch('/api/tasks/tsk_shopify_pdp_layout', {
      version: 2,
      title: 'Update product page layout (Reviewed by Alex)',
    });
    expect(alexReapply.status).toBe(200);
    expect(alexReapply.body.task.version).toBe(3);
    expect(alexReapply.body.task.status).toBe('done');
  });

  it('deduplicates retried task creates by client ID and rejects mismatched payload replays', async () => {
    ws = await createTestWorkspace({ seedPilot: true });
    const jordanAgent = ws.createSessionAgent();
    await jordanAgent.loginAs('jordan@example.test');

    const payload = {
      id: 'tsk_client_retry_99887766',
      projectId: 'prj_q1_launch_campaign',
      title: 'Verify TikTok Spark Ads authorization codes',
      description: 'Confirm creator codes expire after campaign flight end date.',
      status: 'pending',
      dueDate: '2026-12-20',
      link: 'https://ads.tiktok.com/i18n/home',
    };

    // First create -> 201 Created
    const firstCreate = await jordanAgent.post('/api/tasks', payload);
    expect(firstCreate.status).toBe(201);
    expect(firstCreate.body.created).toBe(true);
    expect(firstCreate.body.task.version).toBe(1);

    // Retrying exact same payload after a simulated dropped response -> 200 OK, no duplicate
    const retryCreate = await jordanAgent.post('/api/tasks', payload);
    expect(retryCreate.status).toBe(200);
    expect(retryCreate.body.created).toBe(false);
    expect(retryCreate.body.task.id).toBe(payload.id);

    const rowCount = await ws.db
      .prepare('SELECT COUNT(*) AS count FROM tasks WHERE id = ?')
      .bind(payload.id)
      .first();
    expect(Number(rowCount.count)).toBe(1);

    const eventCount = await ws.db
      .prepare('SELECT COUNT(*) AS count FROM task_events WHERE task_id = ?')
      .bind(payload.id)
      .first();
    expect(Number(eventCount.count)).toBe(1);

    // Reusing the same client ID with a DIFFERENT payload -> 409 IDEMPOTENCY_MISMATCH
    const mismatchedReplay = await jordanAgent.post('/api/tasks', {
      ...payload,
      title: 'Different task reusing same ID',
    });
    expect(mismatchedReplay.status).toBe(409);
    expect(mismatchedReplay.body.error.code).toBe(ERROR_CODES.IDEMPOTENCY_MISMATCH);
  });

  it('rejects unsafe javascript: links and impossible calendar dates', async () => {
    ws = await createTestWorkspace({ seedPilot: true });
    const priyaAgent = ws.createSessionAgent();
    await priyaAgent.loginAs('priya@example.test');

    const xssAttempt = await priyaAgent.post('/api/tasks', {
      id: 'tsk_xss_check_11223344',
      projectId: 'prj_sldm_seo',
      title: 'XSS link probe',
      link: 'javascript:alert(document.cookie)',
    });
    expect(xssAttempt.status).toBe(422);
    expect(xssAttempt.body.error.code).toBe(ERROR_CODES.VALIDATION_ERROR);

    const badDateAttempt = await priyaAgent.post('/api/tasks', {
      id: 'tsk_date_check_11223344',
      projectId: 'prj_sldm_seo',
      title: 'Impossible date probe',
      dueDate: '2026-02-30',
    });
    expect(badDateAttempt.status).toBe(422);
    expect(badDateAttempt.body.error.code).toBe(ERROR_CODES.VALIDATION_ERROR);
  });
});
