import { test, expect } from '@playwright/test';

test.describe('Authentication guards & form validation', () => {
  test('public /builder renders PC component selector for signed-out guests', async ({ page }) => {
    await page.goto('/builder', { waitUntil: 'load' });
    await expect(page).toHaveURL(/\/builder/);
    await expect(page.getByRole('heading', { name: /select pc components/i })).toBeVisible();
  });

  test('signed-out user is redirected from /profile to /signin', async ({ page }) => {
    await page.goto('/profile', { waitUntil: 'domcontentloaded' });
    await expect(page).toHaveURL(/\/signin/);
  });

  test('signed-out user is redirected from /admin to /system-access', async ({ page }) => {
    await page.goto('/admin', { waitUntil: 'domcontentloaded' });
    await expect(page).toHaveURL(/\/system-access/);
  });

  test('auth pages render required controls without uncaught errors', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    for (const route of ['/signin', '/signup', '/forgot-password', '/system-access', '/system-access/signup']) {
      const response = await page.goto(route, { waitUntil: 'domcontentloaded' });
      expect(response?.status(), `Unexpected status on ${route}`).toBeLessThan(400);
      await expect(page.locator('form').first()).toBeVisible();
    }

    expect(pageErrors).toEqual([]);
  });

  test('forgot-password blocks malformed email client-side', async ({ page }) => {
    await page.goto('/forgot-password', { waitUntil: 'domcontentloaded' });

    const emailInput = page.locator('input[type="email"], input[name="email"]').first();
    await expect(emailInput).toBeVisible();
    await emailInput.fill('not-an-email');

    const submitButton = page.locator('button[type="submit"]').first();
    await submitButton.click();

    await expect(page).toHaveURL(/\/forgot-password/);
  });
});
