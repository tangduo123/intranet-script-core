import { test, expect } from '@playwright/test';

test.describe('Test group', () => {
  test('seed', async ({ page }) => {
    const targetBaseUrl = process.env.AIAUTOTEST_TARGET_BASE_URL;
    if (!targetBaseUrl) {
      throw new Error('AIAUTOTEST_TARGET_BASE_URL is required.');
    }
    await page.goto(targetBaseUrl, { waitUntil: 'domcontentloaded' });
    // generate code here.
  });
});
