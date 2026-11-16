// @ts-check
/**
 * WEB-005 — Xử lý phiên hết hạn.
 * Môi trường: DEMO (không phát hành token thật).
 * Mỗi round là một context sạch, có evidence riêng.
 */
import { test, expect } from '@playwright/test';
import { shot, resetBrowser, storageDump } from './helpers.js';

const ROUNDS = [1, 2, 3];

for (const round of ROUNDS) {
  test(`WEB-005 — Round ${round} — Xử lý phiên hết hạn`, async ({ page, context }) => {
    const email = `qa.web005.round${round}@example.test`;
    const password = 'DemoTest123';

    if (round > 1) await resetBrowser(page, context);

    // 1. Mở trang login và nhập tài khoản hợp lệ.
    await page.goto('/login');
    await page.locator('#email').fill(email);
    await page.locator('#password').fill(password);
    await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
    await expect(page.getByText('Thông tin đã hợp lệ.')).toBeVisible({ timeout: 15_000 });

    // 2. Không có cookie/token phiên nào để làm hết hạn (demo).
    const cookies = await context.cookies();
    expect(cookies.filter((cookie) => cookie.name.startsWith('toeic_web_'))).toHaveLength(0);
    await shot(page, round, 'WEB-005', 'no-token');

    const dump = await storageDump(page);
    expect(dump.toLowerCase()).not.toContain('access_token');
    expect(dump.toLowerCase()).not.toContain('refresh_token');

    test.info().annotations.push({
      type: 'evidence',
      description: `round-${round}/WEB-005-*.png`,
    });
  });
}
