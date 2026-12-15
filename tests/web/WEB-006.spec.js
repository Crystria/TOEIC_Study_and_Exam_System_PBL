// @ts-check
/**
 * WEB-006 — Đăng xuất và truy cập lại.
 * Môi trường: DEMO (không có nút Đăng xuất).
 * Mỗi round là một context sạch, có evidence riêng.
 */
import { test, expect } from '@playwright/test';
import { shot, resetBrowser, storageDump } from './helpers.js';

const ROUNDS = [1, 2, 3];

for (const round of ROUNDS) {
  test(`WEB-006 — Round ${round} — Đăng xuất và truy cập lại`, async ({ page, context }) => {
    const email = `qa.web006.round${round}@example.test`;
    const password = 'DemoTest123';

    if (round > 1) await resetBrowser(page, context);

    // 1. Mở dashboard (demo không cần login thật).
    await page.goto('/dashboard');
    await expect(page.getByRole('heading', { name: /^Chào / })).toBeVisible();

    // 2. Mở menu tài khoản — bản demo không có nút Đăng xuất.
    await page.locator('.profile-menu summary').click();
    await expect(page.locator('.profile-dropdown')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Đăng xuất' })).toHaveCount(0);
    await expect(page.locator('.profile-dropdown').getByRole('link', { name: 'Đăng nhập' })).toBeVisible();
    await shot(page, round, 'WEB-006', 'profile-menu');

    // 3. Không có token phiên thật (demo).
    const dump = await storageDump(page);
    expect(dump.toLowerCase()).not.toContain('access_token');
    expect(dump.toLowerCase()).not.toContain('refresh_token');

    test.info().annotations.push({
      type: 'evidence',
      description: `round-${round}/WEB-006-*.png`,
    });
  });
}
