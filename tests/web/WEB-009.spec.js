// @ts-check
/**
 * WEB-009 — Bắt đầu Full Test.
 * Môi trường: DEMO (phiên cục bộ trên trình duyệt, không tạo Attempt server).
 * Mỗi round là một context sạch, có evidence riêng.
 */
import { test, expect } from '@playwright/test';
import { shot, resetBrowser, storageDump } from './helpers.js';

const ROUNDS = [1, 2, 3];
const TITLE = 'TOEIC toàn diện 01';

/** Đọc đồng hồ "HH:MM:SS" và đổi sang số giây. */
async function timerSeconds(page) {
  const text = (await page.locator('[role="timer"] strong').textContent()) ?? '';
  const match = text.trim().match(/^(?:(\d{2}):)?(\d{2}):(\d{2})$/);
  if (!match) return null;
  return Number(match[1] ?? 0) * 3600 + Number(match[2]) * 60 + Number(match[3]);
}

for (const round of ROUNDS) {
  test(`WEB-009 — Round ${round} — Bắt đầu Full Test`, async ({ page, context }) => {
    if (round > 1) await resetBrowser(page, context);

    // 1. Từ thư viện → chi tiết Full Test → trang chuẩn bị.
    await page.goto('/exam');
    await page.getByRole('link', { name: `Xem chi tiết: ${TITLE}` }).click();
    await expect(page).toHaveURL(/\/exam\/full-test-01/);
    await page.getByRole('button', { name: /Tiếp tục chuẩn bị/ }).click();
    await expect(page).toHaveURL(/\/exam\/full-test-01\/prepare/);
    await expect(page.getByRole('heading', { name: 'Chuẩn bị làm bài' })).toBeVisible();

    // 2. Đối chiếu phạm vi: 200 câu, 120 phút demo, đủ 7 Part.
    const total = page.locator('.exam-prepare-total');
    await expect(total).toContainText('200 câu');
    await expect(total).toContainText('120 phút · thời lượng demo');
    await expect(page.locator('.exam-prepare-parts li')).toHaveCount(7);

    // 3. Xác nhận checklist rồi bấm kiểm tra chuẩn bị.
    await page.getByText('Tôi đã kiểm tra chế độ và các Part').click();
    await page.getByText('Tôi đã dành đủ thời gian và không gian yên tĩnh').click();
    await page.getByText('Tôi đã chuẩn bị tai nghe hoặc loa').click();
    await page.getByRole('button', { name: /Kiểm tra chuẩn bị/ }).click();
    await expect(page.getByText('Lựa chọn hợp lệ trong bản demo.')).toBeVisible();
    await shot(page, round, 'WEB-009', 'prepare');

    // 4. Bắt đầu phiên.
    await page.getByRole('button', { name: 'Bắt đầu phiên demo' }).click();
    await expect(page).toHaveURL(/\/exam\/full-test-01\/take\?local=local-exam-[a-z0-9-]+/);

    // 5. Quan sát câu hỏi và đồng hồ.
    await expect(page.getByText('Phiên demo cục bộ')).toBeVisible();
    const timer = page.locator('[role="timer"]');
    await expect(timer).toHaveAttribute('aria-label', 'Thời gian còn lại');
    await expect(timer).toContainText('còn lại');
    const first = await timerSeconds(page);
    expect(first).not.toBeNull();
    expect(first).toBeGreaterThan(119 * 60); // ~02:00:00, có thể đã trôi vài giây.
    await expect(page.locator('.player-section-bar')).toContainText('Câu 1 · vị trí 1/200');
    await expect(page.getByText('chưa có Attempt và chưa gửi đáp án lên server')).toBeVisible();
    await shot(page, round, 'WEB-009', 'started');

    // Đồng hồ thực sự chạy (giảm sau ~3 giây).
    await page.waitForTimeout(3000);
    const second = await timerSeconds(page);
    expect(second).not.toBeNull();
    expect(second).toBeLessThan(first);

    // 6. Bảng câu hỏi đủ 200 câu và chuyển được câu.
    const mapButtons = page.locator('.player-map button[aria-label^="Câu "]');
    await expect(mapButtons).toHaveCount(200);
    await page.getByRole('button', { name: 'Câu tiếp' }).click();
    await expect(page.locator('.player-section-bar')).toContainText('Câu 2 · vị trí 2/200');
    await shot(page, round, 'WEB-009', 'question-2');

    // 7. Chưa lộ đáp án đúng trong phiên thi.
    await expect(page.locator('.review-correct')).toHaveCount(0);
    await expect(page.getByText(/Đáp án đúng/)).toHaveCount(0);

    // 8. Không có token/cookie phiên thật (demo); ID phiên chỉ là local trên trình duyệt.
    const dump = await storageDump(page);
    expect(dump.toLowerCase()).not.toContain('access_token');
    expect(dump.toLowerCase()).not.toContain('refresh_token');

    test.info().annotations.push({
      type: 'evidence',
      description: `round-${round}/WEB-009-*.png`,
    });
  });
}
