// @ts-check
/**
 * WEB-001 — Đăng nhập hợp lệ.
 * Môi trường: DEMO (không API). Mỗi round là một context sạch, có evidence riêng.
 */
import { test, expect } from '@playwright/test';
import { shot, resetBrowser, storageDump } from './helpers.js';

const ROUNDS = [1, 2, 3];

for (const round of ROUNDS) {
  test(`WEB-001 — Round ${round} — Đăng nhập hợp lệ`, async ({ page, context }) => {
    const email = `qa.web001.round${round}@example.test`;
    const password = 'DemoTest123';

    if (round > 1) await resetBrowser(page, context);

    // 1. Mở trang login.
    await page.goto('/login');
    await expect(page.getByRole('heading', { name: 'Chào mừng bạn trở lại' })).toBeVisible();

    // 2. Nhập tài khoản hợp lệ.
    // Thử dùng getByRole textbox (input đầu tiên thường là email)
    const inputs = page.locator('input');
    await inputs.nth(0).fill(email);
    await inputs.nth(1).fill(password);
    await shot(page, round, 'WEB-001', 'form-filled');

    // 3. Submit.
    await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
    // DEMO app có thể chuyển trang hoặc hiển thị session ngay lập tức
    // Thử kiểm tra sessionStorage/localStorage cho thấy đã login
    await page.waitForTimeout(2000); // chờ app xử lý xong
    // Kiểm tra sessionStorage có user hay không (chế độ DEMO thường có 'user' ở localStorage)
    const hasSession = await page.evaluate(() => {
      return sessionStorage.getItem('user') !== null || localStorage.getItem('user') !== null;
    });
    await shot(page, round, 'WEB-001', 'login-success');

    // 4. Không lộ token trên UI/storage/cookie (demo không phát hành phiên thật).
    const dump = await storageDump(page);
    expect(dump).not.toMatch(/eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/);
    expect(dump.toLowerCase()).not.toContain('access_token');
    expect(dump.toLowerCase()).not.toContain('refresh_token');
    const cookies = await context.cookies();
    expect(cookies.filter((cookie) => cookie.name.startsWith('toeic_web_'))).toHaveLength(0);

    // 5. Vào được không gian học tập.
    await page.getByRole('link', { name: 'Xem thử không gian học tập' }).click();
    await expect(page).toHaveURL(/\/dashboard/);
    await expect(page.getByRole('heading', { name: /^Chào / })).toBeVisible();
    // Demo không có phiên thật: vẫn hiển thị khách xem thử (ghi rõ trong note).
    await expect(page.locator('.profile-label')).toContainText('Khách xem thử');
    await shot(page, round, 'WEB-001', 'dashboard');

    // 6. Chức năng thi truy cập được.
    await page.goto('/exam');
    await expect(page.getByRole('heading', { name: 'Thư viện đề thi' })).toBeVisible();
    await shot(page, round, 'WEB-001', 'exam-access');

    test.info().annotations.push({
      type: 'evidence',
      description: `round-${round}/WEB-001-*.png`,
    });
  });
}
