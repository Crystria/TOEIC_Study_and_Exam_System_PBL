// @ts-check
/**
 * WEB-003 — Form login thiếu/sai dữ liệu.
 * Môi trường: DEMO (không API).
 * Mỗi round là một context sạch, có evidence riêng.
 */
import { test, expect } from '@playwright/test';
import { shot, resetBrowser, storageDump } from './helpers.js';

const ROUNDS = [1, 2, 3];

for (const round of ROUNDS) {
  test(`WEB-003 — Round ${round} — Form login thiếu/sai dữ liệu`, async ({ page, context }) => {
    if (round > 1) await resetBrowser(page, context);

    // 1. Mở trang login.
    await page.goto('/login');
    await expect(page.getByRole('heading', { name: 'Chào mừng bạn trở lại' })).toBeVisible();

    const submit = page.getByRole('button', { name: 'Đăng nhập', exact: true });

    // 2. Bỏ trống cả hai trường.
    await submit.click();
    await expect(page.getByText('Vui lòng kiểm tra các trường được đánh dấu bên dưới.')).toBeVisible();
    await expect(page.locator('#email')).toHaveAttribute('aria-invalid', 'true');
    await expect(page.locator('#password')).toHaveAttribute('aria-invalid', 'true');
    await shot(page, round, 'WEB-003', 'empty-both');

    // 3. Chỉ bỏ trống mật khẩu.
    await page.locator('#email').fill('qa@example.test');
    await submit.click();
    await expect(page.locator('#email')).not.toHaveAttribute('aria-invalid', 'true');
    await expect(page.locator('#password')).toHaveAttribute('aria-invalid', 'true');
    await shot(page, round, 'WEB-003', 'missing-password');

    // 4. Email sai định dạng.
    await page.locator('#email').fill('khong-phai-email');
    await page.locator('#password').fill('DemoTest123');
    await submit.click();
    await expect(page.getByText('Vui lòng nhập địa chỉ email hợp lệ.')).toBeVisible();
    await expect(page.getByText('Thông tin đã hợp lệ.')).toHaveCount(0);
    expect(page.url()).toContain('/login');
    await shot(page, round, 'WEB-003', 'bad-email');

    test.info().annotations.push({
      type: 'evidence',
      description: `round-${round}/WEB-003-*.png`,
    });
  });
}
