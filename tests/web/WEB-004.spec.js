// @ts-check
/**
 * WEB-004 — Duy trì phiên sau tải lại.
 * Môi trường: DEMO (không API).
 * Mỗi round là một context sạch, có evidence riêng.
 */
import { test, expect } from '@playwright/test';
import { shot, resetBrowser, storageDump } from './helpers.js';

const ROUNDS = [1, 2, 3];

for (const round of ROUNDS) {
  test(`WEB-004 — Round ${round} — Duy trì phiên sau tải lại`, async ({ page, context }) => {
    const email = `qa.web004.round${round}@example.test`;
    const password = 'DemoTest123';

    if (round > 1) await resetBrowser(page, context);

    // 1. Mở trang login và nhập tài khoản hợp lệ.
    await page.goto('/login');
    await page.locator('#email').fill(email);
    await page.locator('#password').fill(password);
    await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
    await expect(page.getByText('Thông tin đã hợp lệ.')).toBeVisible({ timeout: 15_000 });

    // 2. Vào không gian học tập.
    await page.getByRole('link', { name: 'Xem thử không gian học tập' }).click();
    await expect(page).toHaveURL(/\/dashboard/);
    await expect(page.getByRole('heading', { name: /^Chào / })).toBeVisible();
    const beforeLabel = await page.locator('.profile-label').textContent();
    await shot(page, round, 'WEB-004', 'before-reload');

    // 3. Reload trang.
    await page.reload();
    await expect(page).toHaveURL(/\/dashboard/);
    await expect(page.getByRole('heading', { name: /^Chào / })).toBeVisible();
    const afterLabel = await page.locator('.profile-label').textContent();
    await shot(page, round, 'WEB-004', 'after-reload');

    // 4. Không đổi user và không mất điều hướng sau reload.
    expect(afterLabel).toBe(beforeLabel);

    // 5. Không có token phiên thật (demo).
    const dump = await storageDump(page);
    expect(dump).not.toMatch(/eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/);
    expect(dump.toLowerCase()).not.toContain('access_token');
    expect(dump.toLowerCase()).not.toContain('refresh_token');

    test.info().annotations.push({
      type: 'evidence',
      description: `round-${round}/WEB-004-*.png`,
    });
  });
}
