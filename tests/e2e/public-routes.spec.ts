import { test, expect } from '@playwright/test';

const PUBLIC_ROUTES = ['/', '/about', '/team', '/faq', '/contact', '/parts', '/pre-builts', '/builder'];

test.describe('Public routes smoke & resilience', () => {
  for (const route of PUBLIC_ROUTES) {
    test(`renders ${route} cleanly without uncaught errors`, async ({ page }) => {
      const pageErrors: string[] = [];
      page.on('pageerror', (err) => pageErrors.push(err.message));

      const response = await page.goto(route, { waitUntil: 'domcontentloaded' });
      expect(response, `Expected HTTP response for ${route}`).not.toBeNull();
      expect(response?.status(), `Unexpected 4xx/5xx status on ${route}`).toBeLessThan(400);

      await expect(page.locator('body')).toBeVisible();
      await expect(page.locator('body')).not.toBeEmpty();

      expect(pageErrors, `Uncaught page errors on ${route}: ${pageErrors.join('; ')}`).toEqual([]);
    });
  }

  test('FAQ filters matching questions and shows empty state on unmatched query', async ({ page }) => {
    await page.goto('/faq', { waitUntil: 'load' });

    const searchInput = page.getByPlaceholder(/search/i).first();
    await expect(searchInput).toBeVisible();

    await expect(async () => {
      await searchInput.fill('shipping');
      await expect(page.getByText(/shipping/i).first()).toBeVisible({ timeout: 2000 });
    }).toPass({ timeout: 10_000 });

    await expect(async () => {
      await searchInput.fill('zzzz-nonexistent-faq-query-999');
      await expect(page.getByText(/no matching questions/i)).toBeVisible({ timeout: 2000 });
    }).toPass({ timeout: 10_000 });
  });

  test('Public parts and pre-built catalogs stay accessible when signed out', async ({ page }) => {
    await page.goto('/parts', { waitUntil: 'load' });
    await expect(page).toHaveURL(/\/parts/);

    const partsSearch = page.getByPlaceholder(/search parts/i).first();
    await expect(partsSearch).toBeVisible();

    await expect(async () => {
      await partsSearch.fill('zzzz-impossible-part-999');
      await expect(page.getByText(/no parts match/i)).toBeVisible({ timeout: 2000 });
    }).toPass({ timeout: 10_000 });

    await page.goto('/pre-builts', { waitUntil: 'load' });
    await expect(page).toHaveURL(/\/pre-builts/);
  });

  test('Negative lookups handle unknown part IDs and invalid QR tokens gracefully', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/parts/nonexistent-product-id-999999', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('body')).toBeVisible();

    await page.goto('/q/invalid-token-999999', { waitUntil: 'domcontentloaded' });
    await expect(page.getByText(/unavailable|not found|invalid/i).first()).toBeVisible();

    expect(pageErrors).toEqual([]);
  });

  test('Home and Parts pages avoid horizontal overflow at current viewport', async ({ page }) => {
    for (const route of ['/', '/parts']) {
      await page.goto(route, { waitUntil: 'load' });
      await expect(page.locator('main, body').first()).toBeVisible();
      const overflow = await page.evaluate(() => {
        return document.documentElement.scrollWidth - window.innerWidth;
      });
      expect(overflow, `Horizontal overflow detected on ${route}`).toBeLessThanOrEqual(1);
    }
  });
});
