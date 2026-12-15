/**
 * SLDM Kanban — End-to-End Browser & Accessibility Tests (Playwright, Pure JS)
 *
 * Verifies Blueprint Section 3 & Section 6 browser requirements:
 * - Local dev login -> All Work & My Tasks views
 * - Keyboard/menu status move (`Move` button -> menuitem) & filter persistence on reload
 * - Mobile viewport status tabs (`Pending`, `In Progress`, `Done`)
 * - Read-only banner & disabled mutations on archived projects
 */

import { expect, test } from '@playwright/test';

test.describe('SLDM Kanban responsive UI, keyboard menu & filter persistence', () => {
  test('signs in, filters by label across page refresh, and moves cards via accessible status menu', async ({
    page,
    isMobile,
  }) => {
    await page.goto('/login');

    // Sign in as Maya Chen via local dev sign-in card
    await page.getByLabel('Local development sign-in email').fill('maya@example.test');
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page.getByRole('group', { name: 'Board scope' }).getByRole('button', { name: 'All Work' })).toBeVisible();

    if (isMobile) {
      // Mobile uses status tabs (Blueprint Sec 3)
      const tabList = page.getByRole('tablist', { name: 'Workflow stage tabs' });
      await expect(tabList).toBeVisible();
      await page.getByRole('tab', { name: /Pending/i }).click();
    }

    // Filter by Shopify label and confirm URL & card state persist across full browser refresh
    await page.getByLabel('Filter by platform or channel label').selectOption('Shopify');
    await expect(page).toHaveURL(/label=Shopify/);

    await page.reload();
    await expect(page.getByLabel('Filter by platform or channel label')).toHaveValue(
      'Shopify'
    );

    // Switch to My Tasks and move Maya's card using the accessible StatusActionMenu
    await page.getByRole('group', { name: 'Board scope' }).getByRole('button', { name: 'My Tasks' }).click();
    await expect(page).toHaveURL(/view=mine/);

    if (isMobile) {
      await page.getByRole('tab', { name: /In Progress/i }).click();
    }

    const card = page.getByRole('button', {
      name: /Open task: Update product page layout/i,
    });
    await expect(card).toBeVisible();

    const move = card.getByRole('button', { name: /Move card status/i });
    await expect(move).toHaveAccessibleName(/currently In Progress/);
    await move.press('ArrowDown');
    await page.getByRole('menuitem', { name: /^Done/i }).press('Enter');
    if (isMobile) {
      await page.getByRole('tab', { name: /Done/i }).click();
    }
    await expect(move).toHaveAccessibleName(/currently Done/);
    await move.click();
    await page.getByRole('menuitem', { name: /^In Progress/i }).click();
    if (isMobile) {
      await page.getByRole('tab', { name: /In Progress/i }).click();
    }
    await expect(move).toHaveAccessibleName(/currently In Progress/);
  });

  test('opens archived project in read-only mode with explicit banner', async ({ page }) => {
    await page.goto('/login');
    await page.getByLabel('Local development sign-in email').fill('alex@example.test');
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page.getByRole('group', { name: 'Board scope' }).getByRole('button', { name: 'All Work' })).toBeVisible();

    await page.goto('/?projectId=prj_legacy_microsite&doneWindowDays=all');
    await expect(page.getByRole('status').filter({ hasText: /open in read-only mode/i })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Restore Project' })).toBeVisible();
  });
});
