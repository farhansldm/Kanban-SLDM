/**
 * SLDM Kanban — Blueprint Section 6 End-to-End Workflow, Archive & Offboarding Tests
 */

import { afterEach, describe, expect, it } from 'vitest';
import { ERROR_CODES } from '../../src/shared/errors.js';
import { createTestWorkspace } from '../helpers/test-harness.js';

describe('End-to-end agency workflow, completion/reopen, archive lock & guided offboarding', () => {
  let ws;

  afterEach(() => {
    if (ws) ws.close();
  });

  it('completes the full Blueprint Section 6 end-to-end scenario across all 3 work areas', async () => {
    // Start from an empty unseeded database to verify fresh workspace bootstrap -> full pilot setup
    ws = await createTestWorkspace({ seedPilot: false });
    const admin = ws.createSessionAgent();
    const teammate = ws.createSessionAgent();

    // Bootstrap Admin claims initial admin account
    const adminLogin = await admin.loginAs('alex@example.test', 'Alex Rivera');
    expect(adminLogin.status).toBe(200);
    expect(adminLogin.body.user.role).toBe('admin');

    // Create 1 Shopify project, 1 Multi-channel Marketing project, and 1 SLDM SEO project
    const shopifyProj = await admin.post('/api/projects', {
      title: 'Client Storefront Refresh',
      area: 'Websites',
      labels: ['Shopify'],
    });
    expect(shopifyProj.status).toBe(201);

    const marketingProj = await admin.post('/api/projects', {
      title: 'Product Launch Campaign',
      area: 'Marketing',
      labels: ['TikTok', 'Facebook', 'Instagram', 'Google Ads'],
    });
    expect(marketingProj.status).toBe(201);

    const seoProj = await admin.post('/api/projects', {
      title: 'SLDM SEO',
      area: 'Internal',
      labels: ['In-house'],
    });
    expect(seoProj.status).toBe(201);

    // Create intake tasks in each area
    const tWeb = await admin.post('/api/tasks', {
      id: 'tsk_e2e_shopify_01',
      projectId: shopifyProj.body.project.id,
      title: 'Update product page layout',
    });
    const tMkt = await admin.post('/api/tasks', {
      id: 'tsk_e2e_marketing_01',
      projectId: marketingProj.body.project.id,
      title: 'Review Instagram launch creative',
    });
    const tSeo = await admin.post('/api/tasks', {
      id: 'tsk_e2e_internal_seo_01',
      projectId: seoProj.body.project.id,
      title: 'Update title tags on the SLDM service pages',
    });
    expect(tWeb.status).toBe(201);
    expect(tMkt.status).toBe(201);
    expect(tSeo.status).toBe(201);

    // Admin adds teammate by work email; teammate signs in and activates
    const inviteRes = await admin.post('/api/people', {
      email: 'elena@example.test',
      displayName: 'Elena Vance',
      role: 'member',
    });
    expect(inviteRes.status).toBe(201);
    expect(inviteRes.body.person.status).toBe('pending');

    const elenaLogin = await teammate.loginAs('elena@example.test');
    expect(elenaLogin.status).toBe(200);
    const elenaId = elenaLogin.body.user.id;

    // Moving unassigned card into In Progress without an assignee fails with ASSIGNEE_REQUIRED
    const missingOwnerMove = await teammate.patch(`/api/tasks/${tMkt.body.task.id}`, {
      version: 1,
      status: 'in_progress',
    });
    expect(missingOwnerMove.status).toBe(422);
    expect(missingOwnerMove.body.error.code).toBe(ERROR_CODES.ASSIGNEE_REQUIRED);

    // Assign Elena & move to In Progress in the same action
    const startMove = await teammate.patch(`/api/tasks/${tMkt.body.task.id}`, {
      version: 1,
      status: 'in_progress',
      assigneeId: elenaId,
    });
    expect(startMove.status).toBe(200);
    expect(startMove.body.task.status).toBe('in_progress');
    expect(startMove.body.task.assignee.id).toBe(elenaId);

    // Verify Elena sees her assigned card on My Tasks (view=mine) and label=TikTok filter
    const myTasksBoard = await teammate.get('/api/tasks?view=mine');
    expect(myTasksBoard.status).toBe(200);
    expect(myTasksBoard.body.totalMatchingCards).toBe(1);
    expect(myTasksBoard.body.columns.in_progress.items[0].id).toBe('tsk_e2e_marketing_01');

    const tiktokBoard = await teammate.get('/api/tasks?label=TikTok');
    expect(tiktokBoard.status).toBe(200);
    expect(tiktokBoard.body.totalMatchingCards).toBe(1);

    // Move to Done -> sets completedAt; Reopen to In Progress -> clears completedAt & retains history
    const doneMove = await teammate.patch(`/api/tasks/${tMkt.body.task.id}`, {
      version: 2,
      status: 'done',
    });
    expect(doneMove.status).toBe(200);
    expect(doneMove.body.task.completedAt).toBeTruthy();

    const reopenMove = await teammate.patch(`/api/tasks/${tMkt.body.task.id}`, {
      version: 3,
      status: 'in_progress',
    });
    expect(reopenMove.status).toBe(200);
    expect(reopenMove.body.task.completedAt).toBeNull();
    // Events include created + assignee_changed + 3 status_changed events (pending->in_progress->done->in_progress)
    const statusEvents = reopenMove.body.task.events.filter(
      (e) => e.eventType === 'status_changed'
    );
    expect(statusEvents).toHaveLength(3);
  });

  it('locks archived projects into read-only mode and preserves all cards across archive & restore', async () => {
    ws = await createTestWorkspace({ seedPilot: true });
    const admin = ws.createSessionAgent();
    await admin.loginAs('alex@example.test');

    // Archive Shopify project
    const archiveRes = await admin.patch('/api/projects/prj_shopify_refresh', {
      archived: true,
    });
    expect(archiveRes.status).toBe(200);
    expect(archiveRes.body.project.isArchived).toBe(true);
    expect(archiveRes.body.project.isReadOnly).toBe(true);

    // Opening the archived project board directly still shows its preserved tasks in read-only mode
    const archivedBoard = await admin.get('/api/tasks?projectId=prj_shopify_refresh');
    expect(archivedBoard.status).toBe(200);
    expect(archivedBoard.body.activeProject.isArchived).toBe(true);
    expect(archivedBoard.body.totalMatchingCards).toBe(3);

    // Attempting to edit or create a card inside the archived project is blocked with 409 PROJECT_ARCHIVED
    const blockedEdit = await admin.patch('/api/tasks/tsk_shopify_pdp_layout', {
      version: 1,
      status: 'done',
    });
    expect(blockedEdit.status).toBe(409);
    expect(blockedEdit.body.error.code).toBe(ERROR_CODES.PROJECT_ARCHIVED);

    const blockedCreate = await admin.post('/api/tasks', {
      id: 'tsk_blocked_archived_create',
      projectId: 'prj_shopify_refresh',
      title: 'Should fail while archived',
    });
    expect(blockedCreate.status).toBe(409);
    expect(blockedCreate.body.error.code).toBe(ERROR_CODES.PROJECT_ARCHIVED);

    // Restore project -> same tasks remain intact and become editable again
    const restoreRes = await admin.patch('/api/projects/prj_shopify_refresh', {
      archived: false,
    });
    expect(restoreRes.status).toBe(200);
    expect(restoreRes.body.project.isArchived).toBe(false);

    const allowedEdit = await admin.patch('/api/tasks/tsk_shopify_pdp_layout', {
      version: 1,
      status: 'done',
    });
    expect(allowedEdit.status).toBe(200);
    expect(allowedEdit.body.task.status).toBe('done');
  });

  it('enforces guided offboarding for open tasks while preserving inactive marker on Done cards', async () => {
    ws = await createTestWorkspace({ seedPilot: true });
    const admin = ws.createSessionAgent();
    await admin.loginAs('alex@example.test');

    // Priya owns 1 In Progress task (`tsk_seo_service_titles`) and 1 Done task (`tsk_seo_xml_sitemap`)
    // Attempting to deactivate Priya without `openTaskAction` returns 409 OPEN_TASKS_REQUIRE_TRIAGE
    const missingAction = await admin.patch('/api/people/per_priya_seo', {
      status: 'inactive',
    });
    expect(missingAction.status).toBe(409);
    expect(missingAction.body.error.code).toBe(ERROR_CODES.OPEN_TASKS_REQUIRE_TRIAGE);
    expect(missingAction.body.error.details.counts.openTotal).toBe(1);

    // Deactivate Priya with `return_to_pending`
    const offboardRes = await admin.patch('/api/people/per_priya_seo', {
      status: 'inactive',
      openTaskAction: 'return_to_pending',
    });
    expect(offboardRes.status).toBe(200);
    expect(offboardRes.body.person.status).toBe('inactive');

    // Her open In Progress card returned cleanly to Pending (unassigned)
    const triagedTask = await admin.get('/api/tasks/tsk_seo_service_titles');
    expect(triagedTask.body.task.status).toBe('pending');
    expect(triagedTask.body.task.assigneeId).toBeNull();

    // Her historical Done card retains her assignment with `isInactive: true`
    const historicalDone = await admin.get('/api/tasks/tsk_seo_xml_sitemap');
    expect(historicalDone.body.task.status).toBe('done');
    expect(historicalDone.body.task.assignee.id).toBe('per_priya_seo');
    expect(historicalDone.body.task.assignee.isInactive).toBe(true);
  });
});
