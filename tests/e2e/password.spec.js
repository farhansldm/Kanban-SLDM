import { startPhp } from '../helpers/php-server.js';
import { test, expect } from '@playwright/test';
import { serve } from '@hono/node-server';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { NodeD1Database, getNodeDatabase } from '../../src/server/db/node-d1-adapter.js';
import { exportWorkspaceSnapshot } from '../../scripts/backup-export.js';
import { restoreWorkspaceSnapshot } from '../../scripts/backup-restore.js';
import { verifyWorkspaceIntegrity } from '../../scripts/backup-verify.js';

test('administrator and employee run a complete password workspace', async ({ browser, page: admin, isMobile }) => {
  test.setTimeout(120000);
  const origin = 'http://127.0.0.1:18892';
  const key = randomBytes(24).toString('hex');
  const php = ['1','sqlite'].includes(process.env.TEST_CPANEL);
  let close;
  if (php) close = await startPhp(key,origin);
  else {
    Object.assign(process.env, { AUTH_MODE: 'password', ENABLE_DEV_AUTH: 'false',
      ENVIRONMENT: 'development', NODE_ENV: 'development', APP_ORIGIN: origin,
      PASSWORD_SETUP_KEY: key, SQLITE_DB_PATH: ':memory:' });
    const { app } = await import('../../src/server/node-server.js');
    const server = serve({ fetch: app.fetch, hostname: '127.0.0.1', port: 18892 });
    await once(server, 'listening');
    close = () => {
      server.close();
      server.closeAllConnections();
      getNodeDatabase().close();
    };
  }
  const employee = await browser.newPage({ viewport: admin.viewportSize(), isMobile, hasTouch: isMobile });
  const owner = 'owner@example.test';
  const staff = 'employee@example.test';
  const password = 'Private local test phrase 1';
  const next = 'Private local test phrase 2';
  const errors = [];
  for (const page of [admin, employee]) {
    page.on('pageerror', error => errors.push(error.message));
    page.on('dialog', dialog => dialog.accept());
    page.setDefaultTimeout(9000);
  }
  const button = (p, name) => p.getByRole('button', { name, exact: true });
  const board = p => expect(p.getByLabel('Search cards or projects')).toBeVisible();
  async function login(p, email, secret, code) {
    await p.goto(origin + '/login');
    if (code && email !== owner) await button(p, 'Use a setup or reset code').click();
    await p.getByLabel('Email', { exact: true }).fill(email);
    if (code) {
      await p.getByLabel('Setup code').fill(code);
      await p.getByLabel('Confirm password').fill(secret);
    }
    await p.locator('input[name=password]').fill(secret);
    await button(p, code ? 'Set password and sign in' : 'Sign in').click();
  }
  async function nav(p, name) {
    if (isMobile) await p.getByLabel('Open navigation menu').click();
    await button(p, name).click();
  }
  try {
    await login(admin, owner, password, 'incorrect');
    await expect(admin.getByRole('alert')).toBeVisible();
    await login(admin, owner, password, key);
    await board(admin);
    await admin.goto(origin + '/people');
    await button(admin, 'Add Staff Member').click();
    await admin.locator('#invite-email').fill(staff);
    await admin.locator('#invite-name').fill('Sam');
    await admin.locator('button[form=invite-staff-form]').click();
    const code = await admin.getByLabel('One-time setup code').inputValue();
    await button(admin, 'Done').click();
    await login(employee, staff, password, code);
    await board(employee);
    const member = await (await employee.request.get(origin + '/api/me')).json();
    const headers = { Origin: origin, 'X-Requested-With': 'SLDMKanbanHttpClient', 'X-CSRF-Token': member.csrfToken };
    const config = await (await employee.request.get(origin + '/auth/config')).json();
    expect(config).toMatchObject({ firstAdmin: false, devAuthEnabled: false, googleConfigured: false });
    expect((await employee.request.post(origin + '/api/people/' + member.user.id + '/password-code', { headers })).status()).toBe(403);
    expect((await employee.request.post(origin + '/auth/dev-login', { headers, data: { email: owner } })).status()).toBe(404);
    await employee.goto(origin + '/people');
    await expect(employee.getByText(staff, { exact: true }).last()).toBeVisible();
    await expect(button(employee, 'Add Staff Member')).toHaveCount(0);
    await employee.goto(origin + '/projects');
    await expect(employee.getByLabel('Search projects')).toBeVisible();
    await expect(button(employee, 'New Project')).toHaveCount(0);
    await admin.goto(origin + '/projects');
    for (const [title, area, label] of [['Shop','Websites','Shopify'],['Advertising','Marketing','TikTok'],['SEO','Internal','In-house']]) {
      await button(admin, 'New Project').click();
      const dialog = admin.getByRole('dialog');
      await dialog.getByPlaceholder('Project name').fill(title);
      await dialog.getByText(area, { exact: true }).click();
      await dialog.getByText(label, { exact: true }).click();
      await admin.locator('button[form=project-modal-form]').click();
      await expect(dialog).toHaveCount(0);
      await expect(button(admin, 'Archive ' + title)).toBeVisible();
    }
    await admin.goto(origin);
    await board(admin);
    await admin.keyboard.press('n');
    await admin.locator('#new-task-project').selectOption({ label: 'Shop (Websites)' });
    await admin.getByPlaceholder('Task title').fill('Publish product page');
    await admin.locator('#new-task-assignee').selectOption({ label: 'Sam (' + staff + ')' });
    await admin.locator('button[form=task-create-form]').click();
    await expect(admin.getByRole('dialog')).toHaveCount(0);
    const list = async query => {
      const response = await employee.request.get(origin+'/api/tasks?'+query);
      expect(response.ok()).toBe(true);
      return response.json();
    };
    const filtered = await list('area=Websites&label=Shopify&q=Publish&view=mine');
    expect(filtered.totalMatchingCards).toBe(1);
    expect((await list('label=TikTok')).totalMatchingCards).toBe(0);
    const original = filtered.columns.pending.items[0];
    const endpoint = origin+'/api/tasks/'+original.id;
    expect((await employee.request.patch(endpoint, {
      headers: { ...headers, 'X-CSRF-Token':'wrong' }, data:{ version:original.version, title:'Invalid' },
    })).status()).toBe(403);
    expect((await employee.request.patch(endpoint, {
      headers, data:{ version:original.version+1, title:'Conflicting edit' },
    })).status()).toBe(409);
    await employee.goto(origin);
    await employee.getByRole('group', {name:'Board scope'}).getByText('My Tasks').click();
    const tab = async label => { if (isMobile) await employee.getByRole('tab', { name: new RegExp(label) }).click(); };
    await tab('Pending');
    const card = button(employee, 'Open task: Publish product page');
    const move = card.locator('xpath=ancestor::article').getByRole('button', { name: /Move card status/i });
    for (const stage of ['In Progress','Done','In Progress']) {
      await move.click();
      await employee.getByRole('menuitem', { name: new RegExp('^' + stage) }).click();
      await tab(stage);
      await expect(move).toHaveAccessibleName(new RegExp('currently ' + stage));
    }
    await card.click();
    await employee.locator('#detail-task-desc').fill('Checked checkout on phone');
    await employee.locator('button[form=task-detail-form]').click();
    await expect(employee.getByText('Task saved.', { exact: true })).toBeVisible();
    await expect(employee.getByText('Save failed')).toHaveCount(0);
    await employee.goto(origin + '/');
    await board(employee);
    await nav(employee, 'Change password');
    await employee.getByLabel('Current password').fill(password);
    await employee.getByLabel('New password', {exact:true}).fill(next);
    await employee.getByLabel('Confirm password').fill(next);
    const [changed] = await Promise.all([
      employee.waitForResponse(r => r.url()===origin+'/auth/password/change' && r.request().method()==='POST'),
      button(employee,'Save and sign out').click(),
    ]);
    expect(changed.status()).toBe(200);
    await expect(button(employee,'Sign in')).toBeVisible();
    await login(employee,staff,password);
    await expect(employee.getByRole('alert')).toBeVisible();
    await login(employee,staff,password,code);
    await expect(employee.getByRole('alert')).toBeVisible();
    await login(employee,staff,next);
    await board(employee);
    await admin.goto(origin + '/projects');
    await button(admin,'Archive Shop').click();
    await expect(button(admin,'Archive Shop')).toHaveCount(0);
    await admin.goto(origin + '/people');
    const row = admin.getByRole('row').filter({hasText:staff});
    await button(row,'Deactivate').click();
    await admin.locator('button[form=offboard-staff-form]').click();
    await expect(button(row,'Reactivate')).toBeVisible();
    await employee.reload();
    await expect(button(employee,'Sign in')).toBeVisible();
    await login(employee,staff,next);
    await expect(employee.getByRole('alert')).toBeVisible();
    await admin.goto(origin + '/projects');
    await admin.getByRole('button',{name:/Archived \(/}).click();
    await button(admin,'Restore').click();
    await expect(button(admin,'Restore')).toHaveCount(0);
    const tasks = async () => (await (await admin.request.get(origin+'/api/tasks')).json()).columns;
    expect((await tasks()).pending.items[0]).toMatchObject({
      status:'pending', assigneeId:null, description:'Checked checkout on phone',
    });
    await admin.goto(origin + '/people');
    await button(row,'Reactivate').click();
    await button(row,'Issue code').click();
    const reset = await admin.getByLabel('One-time setup code').inputValue();
    await login(employee,staff,password,reset);
    await board(employee);
    // Staff can create intake. Starting unowned work must require an active assignee.
    await employee.keyboard.press('n');
    await employee.locator('#new-task-project').selectOption({ label: 'Advertising (Marketing)' });
    await employee.getByPlaceholder('Task title').fill('Review campaign');
    await employee.locator('#new-task-assignee').selectOption('');
    await employee.locator('#new-task-due').fill('2030-05-01');
    await employee.getByText('Flag task as blocked').click();
    await employee.getByPlaceholder(/What is blocking/).fill('Waiting for creative');
    await employee.locator('button[form=task-create-form]').click();
    await expect(employee.getByRole('dialog')).toHaveCount(0);
    await tab('Pending');
    const review = button(employee, 'Open task: Review campaign').locator('xpath=ancestor::article');
    await expect(review).toContainText('Waiting for creative');
    if (isMobile) {
      await review.getByRole('button', { name: /Move card status/ }).click();
      await employee.getByRole('menuitem', { name: /^In Progress/ }).click();
    } else {
      await review.dragTo(employee.getByRole('region', { name: /^In Progress column/ }));
    }
    await employee.locator('#assign-start-select').selectOption(member.user.id);
    await employee.locator('button[form=assign-to-start-form]').click();
    await tab('In Progress');
    await expect(review).toContainText('Sam');
    expect((await tasks()).in_progress.items[0]).toMatchObject({
      title:'Review campaign',status:'in_progress',assigneeId:member.user.id,
    });
    expect((await list('triage=blocked')).totalMatchingCards).toBe(1);
    if (php) {
      const payload = { id: 'pagination-check', title:'Pagination check', projectId:original.projectId };
      const create = () => employee.request.post(origin+'/api/tasks',{headers:{
        ...headers, 'X-CSRF-Token': latest.csrfToken,
      },data:payload});
      const latest = await (await employee.request.get(origin+'/api/me')).json();
      expect((await create()).status()).toBe(201);
      expect((await create()).status()).toBe(200);
      const page = (await list('limit=1')).columns.pending;
      expect(page.totalCount).toBe(2);
      expect(page.hasMore).toBe(true);
      const tail = (await list('column=pending&limit=1&cursorPending='+encodeURIComponent(page.nextCursor))).columns.pending;
      expect(tail.items[0].id).not.toBe(page.items[0].id);
      expect(tail.hasMore).toBe(false);
    }
    await nav(employee,'Sign out');
    await expect(button(employee,'Sign in')).toBeVisible();
    await button(admin, 'Done').click();
    const ownerRow = admin.getByRole('row').filter({ hasText: owner });
    await ownerRow.getByRole('button', { name: /Edit name/ }).click();
    await admin.getByLabel('Display name', { exact: true }).fill('Workspace lead');
    await button(admin, 'Save name').click();
    await expect(ownerRow).toContainText('Workspace lead');
    if (isMobile) await admin.getByLabel('Open navigation menu').click();
    const sidebar = isMobile ? admin.getByRole('dialog') : admin.getByRole('complementary');
    await expect(sidebar.getByText('Workspace lead', { exact: true })).toBeVisible();
    if (isMobile) await sidebar.getByRole('button', { name: 'Close navigation menu' }).click();
    await row.getByRole('combobox').selectOption('admin');
    await expect(ownerRow.getByRole('combobox')).toBeEnabled();
    await ownerRow.getByRole('combobox').selectOption('member');
    await expect(button(admin, 'Add Staff Member')).toHaveCount(0);
    await expect(ownerRow.getByRole('combobox')).toHaveCount(0);
    if (!php) {
      const db = getNodeDatabase();
      const snapshot = await exportWorkspaceSnapshot(db);
      const restored = new NodeD1Database(':memory:');
      try {
        restoreWorkspaceSnapshot(restored,snapshot);
        expect((await verifyWorkspaceIntegrity(restored,snapshot)).ok).toBe(true);
        expect(restored.sqlite.prepare('SELECT count(*) AS n FROM password_credentials').get().n).toBe(2);
        expect(restored.sqlite.prepare('SELECT count(*) AS n FROM password_codes').get().n).toBe(0);
      } finally { restored.close(); }
    }
    expect(errors).toEqual([]);
  } finally {
    await employee.close();
    await close();
  }
});
