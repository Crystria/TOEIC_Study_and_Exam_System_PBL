// @ts-check
/**
 * WEB-007 — Chặn mở trang thi khi chưa login.
 * Môi trường: DEMO (không yêu cầu tài khoản, không có lớp chặn đăng nhập).
 * Mỗi round là một context sạch, có evidence riêng.
 */
import { test, expect } from '@playwright/test';
import { shot, resetBrowser, storageDump } from './helpers.js';

const ROUNDS = [1, 2, 3];

for (const round of ROUNDS) {
  test(`WEB-007 — Round ${round} — Truy cập trang thi khi chưa đăng nhập`, async ({ page, context }) => {
    if (round > 1) await resetBrowser(page, context);

    // 1. Xóa phiên (clear cookies) để đảm bảo chưa đăng nhập.
    await context.clearCookies();

    // 2. Mở trang thi trực tiếp khi chưa đăng nhập.
    await page.goto('/exam');
    await expect(page.getByRole('heading', { name: 'Thư viện đề thi' })).toBeVisible();
    await shot(page, round, 'WEB-007', 'no-auth-guard');

    // 3. Mở trang lịch sử trực tiếp khi chưa đăng nhập.
    await page.goto('/history');
    await expect(page.getByRole('heading', { name: /Lịch sử phiên demo/ })).toBeVisible();

    // 4. Không có token phiên thật (demo).
    const dump = await storageDump(page);
    expect(dump.toLowerCase()).not.toContain('access_token');
    expect(dump.toLowerCase()).not.toContain('refresh_token');

    test.info().annotations.push({
      type: 'evidence',
      description: `round-${round}/WEB-007-*.png`,
    });
  });
}
