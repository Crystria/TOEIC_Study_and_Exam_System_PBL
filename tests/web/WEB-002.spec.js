// @ts-check
/**
 * WEB-002 — Sai thông tin đăng nhập.
 * Môi trường: DEMO (không API, không có kho mật khẩu thật).
 * Mỗi round là một context sạch, có evidence riêng.
 */
import { test, expect } from '@playwright/test';
import { shot, resetBrowser, storageDump } from './helpers.js';

const ROUNDS = [1, 2, 3];

for (const round of ROUNDS) {
  test(`WEB-002 — Round ${round} — Sai thông tin đăng nhập`, async ({ page, context }) => {
    const email = 'khong-ton-tai@example.test';
    const password = 'sai-mat-khau-123';

    if (round > 1) await resetBrowser(page, context);

    // 1. Mở trang login.
    await page.goto('/login');
    await expect(page.getByRole('heading', { name: 'Chào mừng bạn trở lại' })).toBeVisible();

    // 2. Nhập email chưa tồn tại + password sai (cú pháp hợp lệ).
    await page.locator('#email').fill(email);
    await page.locator('#password').fill(password);
    await shot(page, round, 'WEB-002', 'form-filled');

    // 3. Submit.
    await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
    await page.waitForTimeout(600);

    // 4. Vẫn ở trang login, không tạo phiên.
    await expect(page.url()).toContain('/login');
    await shot(page, round, 'WEB-002', 'no-session');

    // 5. Không có token/cookie phiên (demo không phát hành phiên thật).
    const dump = await storageDump(page);
    expect(dump).not.toMatch(/eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/);
    expect(dump.toLowerCase()).not.toContain('access_token');
    expect(dump.toLowerCase()).not.toContain('refresh_token');
    const cookies = await context.cookies();
    expect(cookies.filter((cookie) => cookie.name.startsWith('toeic_web_'))).toHaveLength(0);

    test.info().annotations.push({
      type: 'evidence',
      description: `round-${round}/WEB-002-*.png`,
    });
  });
}
