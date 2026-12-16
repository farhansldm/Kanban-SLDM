import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Local development sign-in email').fill('alex@example.test');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByLabel('Search cards or projects')).toBeVisible();
});

test('directory navigation and search work beyond the first page', async ({ page }) => {
  await page.route('**/api/people*', async route => {
    const response = await route.fetch();
    const json = await response.json();
    json.people = Array.from({ length: 43 }, (_, i) => ({ ...json.people[0], id: 'stub_' + i,
      displayName: 'Testing user ' + i, email: i + '@example.test' }));
    await route.fulfill({ response, json });
  });
  await page.goto('/people');
  await expect(page.locator('tbody tr')).toHaveCount(20);
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Edit name for Testing user 20', exact: true })).toBeVisible();
  await page.getByLabel('Search people').fill('42@example.test');
  await expect(page.locator('tbody tr')).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'Edit name for Testing user 42', exact: true })).toBeVisible();
});

test('a new project and card survive reload without repeated board requests', async ({ page }, info) => {
  const title = 'Review ' + info.project.name;
  await page.goto('/projects');
  await page.getByRole('button', { name: 'New Project' }).click();
  await page.getByPlaceholder('Project name').fill(title);
  await page.locator('button[form="project-modal-form"]').click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByLabel('Search projects').fill(title);
  await expect(page.getByRole('main').getByText(title, { exact: true }).first()).toBeVisible();
  await page.goto('/');
  await expect(page.getByLabel('Search cards or projects')).toBeVisible();
  await page.keyboard.press('n');
  const name = 'Check publishing ' + info.project.name;
  await page.getByPlaceholder('Task title').fill(name);
  const dialog = page.getByRole('dialog');
  await dialog.locator('#new-task-project').selectOption({ label: title + ' (Websites)' });
  let reads = 0;
  page.on('request', request => {
    if (new URL(request.url()).pathname === '/api/tasks' && request.method() === 'GET') reads++;
  });
  await page.locator('button[form="task-create-form"]').click();
  await expect(dialog).toHaveCount(0);
  await expect.poll(() => reads).toBeGreaterThan(0);
  if (info.project.name.includes('mobile')) await page.getByRole('tab', { name: /Pending/ }).click();
  await expect(page.getByText(name, { exact: true }).first()).toBeVisible();
  expect(reads).toBeLessThanOrEqual(2);
  await page.reload();
  if (info.project.name.includes('mobile')) await page.getByRole('tab', { name: /Pending/ }).click();
  await expect(page.getByText(name, { exact: true }).first()).toBeVisible();
});
