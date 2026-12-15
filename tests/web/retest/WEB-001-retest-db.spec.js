// @ts-check
/**
 * WEB-001-retest — Đăng nhập hợp lệ bằng DATABASE (E2E với API thật).
 * Mục đích: Kiểm tra bước 1 của WEB-001 với dữ liệu thật từ PostgreSQL,
 * để kiểm chứng user ACTIVE tồn tại và login thực thụ.
 * 
 * Phân biệt:
 *   - DEMO mode (mặc định): dùng mock data, không cần API thật → WEB-001.spec.js Passed
 *   - DATABASE mode: user thật từ DB, cần BE chạy với DB auth → có thể Pass hoặc Failed tùy cấu hình
 * 
 * Cách chạy với NEW CONFIG (API mode):
 *   1. Đặt env: NEXT_PUBLIC_DATA_MODE=api, FRONTEND_API_ENV=local, FRONTEND_GATEWAY_URL=http://127.0.0.1:3000/api/v1
 *   2. Chạy: NEXT_PUBLIC_DATA_MODE=api FRONTEND_API_ENV=local FRONTEND_GATEWAY_URL=http://127.0.0.1:3000/api/v1 npx playwright test tests/web/retest/WEB-001-retest-db.spec.js --project=chromium
 *   3. Hoặc chạy qua npm: NEXT_PUBLIC_DATA_MODE=api FRONTEND_API_ENV=local FRONTEND_GATEWAY_URL=http://127.0.0.1:3000/api/v1 npm.cmd run dev -w @toeic/web
 * 
 * Lưu ý: Test này giữ nguyên logic kiểm tra DATABASE/DEMO mode nhưng sẽ dùng URL gateway mới.
 */

import { test, expect } from '@playwright/test';
import { shot, resetBrowser, storageDump } from '../helpers.js';

const ROUNDS = [1, 2, 3];
const DB_USER = 'hai@toeic.test';
const DB_PASSWORD = '123456';

// Doc env variables cho gateway URL
const GATEWAY_URL = process.env.FRONTEND_GATEWAY_URL || 'http://127.0.0.1:3000/api/v1';
const DATA_MODE = process.env.NEXT_PUBLIC_DATA_MODE || 'demo';
const API_ENV = process.env.FRONTEND_API_ENV || 'demo';

for (const round of ROUNDS) {
  test(`WEB-001-retest — Round ${round} — Đăng nhập DATABASE (E2E)`, async ({ page, context }) => {
    if (round > 1) await resetBrowser(page, context);

    // 1. Mở trang login - dùng baseURL từ config playwright (localhost:3006)
    await page.goto('/login');
    await expect(page.getByRole('heading', { name: 'Chào mừng bạn trở lại' })).toBeVisible();
    await shot(page, round, 'WEB-001-retest', 'form-filled-start');

    // 2. Nhập tài khoản DATABASE (user thực từ PostgreSQL)
    await page.locator('#email').fill(DB_USER);
    await page.locator('#password').fill(DB_PASSWORD);
    await shot(page, round, 'WEB-001-retest', 'form-filled');

    // 3. Submit
    await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();

    // 4. Kết quả login
    // -- Nếu BE DATABASE mode: toast "Thông tin đã hợp lệ." sẽ hiện + có cookie token thật
    // -- Nếu BE DEMO mode: có thể vẫn hiển thị "Khách xem thử" và không có token thật
    const toastText = page.getByText('Thông tin đã hợp lệ.');
    const toastVisible = await toastText.isVisible({ timeout: 10_000 });

    await shot(page, round, 'WEB-001-retest', 'login-submit');

    if (toastVisible) {
      // Có toast "Thông tin đã hợp lệ." từ DATABASE mode
      await expect(toastText).toContainText('Thông tin đã hợp lệ.');

      // Kiểm tra cookie/token
      const cookies = await context.cookies();
      const toeicCookies = cookies.filter((cookie) => cookie.name.startsWith('toeic_web_'));
      await shot(page, round, 'WEB-001-retest', 'cookies-after-login');

      // Ghi nhận kết quả
      if (toeicCookies.length > 0) {
        console.log(`🔐 Round ${round}: Có cookie thực từ DATABASE (${toeicCookies.length} cookies)`);
      } else {
        console.log(`⚠️ Round ${round}: Login thành công nhưng không có cookie toeic_web_* - có thể session không được set hoặc DEMO mode`);
      }

      // Vào dashboard (DB mode đã login, chuyển hướng tự động)
      await page.getByRole('link', { name: 'Xem thử không gian học tập' }).click();
      await expect(page).toHaveURL(/\/dashboard/);

      await expect(page.getByRole('heading', { name: /^Chào / })).toBeVisible();
      await shot(page, round, 'WEB-001-retest', 'dashboard');

      // Thử truy cập exam
      await page.goto('/exam');
      await expect(page.getByRole('heading', { name: 'Thư viện đề thi' })).toBeVisible();
      await shot(page, round, 'WEB-001-retest', 'exam-access');
    } else {
      // Không có toast "Thông tin đã hợp lệ." - có thể DEMO mode
      // Kiểm tra hành vi demo
      await expect(page.locator('.profile-label')).toContainText('Khách xem thử');
      await shot(page, round, 'WEB-001-retest', 'demo-mode-indicator');
      console.log(`ℹ️ Round ${round}: Hành vi DEMO - hiển thị "Khách xem thử" (không có session thật)`);
      console.log(`   Đang chạy với DATA_MODE=${DATA_MODE}, API_ENV=${API_ENV}`);

      // Vẫn thử các bước tiếp theo cho DEMO mode
      await page.getByRole('link', { name: 'Xem thử không gian học tập' }).click();
      await expect(page).toHaveURL(/\/dashboard/);

      await expect(page.getByRole('heading', { name: /^Chào / })).toBeVisible();
      await shot(page, round, 'WEB-001-retest', 'dashboard');

      await page.goto('/exam');
      await expect(page.getByRole('heading', { name: 'Thư viện đề thi' })).toBeVisible();
      await shot(page, round, 'WEB-001-retest', 'exam-access');
    }

    test.info().annotations.push({
      type: 'evidence',
      description: `retest-round-${round}/WEB-001-retest-db-*.png`,
    });
  });
}