// @ts-check
/**
 * WEB-025 — Lỗi dịch vụ khi mở đề/kết quả.
 * DEMO: dùng kịch bản QA preview=error của app (fault injection), kiểm trạng thái lỗi/retry rõ ràng,
 * dữ liệu đã lưu không mất, không hiển thị demo như kết quả thật.
 */
import { test, expect } from '@playwright/test';
import { shot, resetBrowser, storageDump } from './helpers.js';

const ROUNDS = [1, 2, 3];
const TITLE = 'TOEIC toàn diện 01';
const DRAFT_KEY = 'toeic.exam-demo.v1';

async function readDraft(page) {
  return page.evaluate((key) => {
    const raw = window.localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  }, DRAFT_KEY);
}

for (const round of ROUNDS) {
  test(`WEB-025 — Round ${round} — Lỗi dịch vụ khi mở đề/kết quả`, async ({ page, context }) => {
    if (round > 1) await resetBrowser(page, context);

    // 1. Mở đề với lỗi dịch vụ giả lập.
    await page.goto('/exam?preview=error');
    await expect(page.getByRole('heading', { name: 'Chưa tải được đề thi' })).toBeVisible();
    await expect(page.getByText('Lựa chọn trên đường dẫn vẫn được giữ nguyên.')).toBeVisible();
    // Không hiển thị danh sách đề demo như kết quả thật khi lỗi.
    await expect(page.getByRole('heading', { name: 'Thư viện đề thi' })).toHaveCount(0);
    await shot(page, round, 'WEB-025', 'exam-error');

    // 2. Phục hồi và thử lại.
    await page.getByRole('button', { name: 'Thử lại' }).click();
    await expect(page.getByRole('heading', { name: 'Thư viện đề thi' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Khám phá đề thi' })).toBeVisible();
    await shot(page, round, 'WEB-025', 'exam-recovered');

    // 3. Tạo 1 bài đã nộp để kiểm mở kết quả/khi lỗi không mất bài.
    await page.getByRole('link', { name: `Xem chi tiết: ${TITLE}` }).click();
    await page.getByRole('button', { name: /Tiếp tục chuẩn bị/ }).click();
    await page.getByText('Tôi đã kiểm tra chế độ và các Part').click();
    await page.getByText('Tôi đã dành đủ thời gian và không gian yên tĩnh').click();
    await page.getByText('Tôi đã chuẩn bị tai nghe hoặc loa').click();
    await page.getByRole('button', { name: /Kiểm tra chuẩn bị/ }).click();
    await expect(page.getByText('Lựa chọn hợp lệ trong bản demo.')).toBeVisible();
    await page.getByRole('button', { name: 'Bắt đầu phiên demo' }).click();
    await expect(page).toHaveURL(/\/exam\/full-test-01\/take\?local=local-exam-/);
    const qid = await page.locator('.player-question.is-current input').first().getAttribute('name');
    await page.locator('.player-question.is-current .player-option', { hasText: /^A/ }).click();
    await expect.poll(async () => (await readDraft(page))?.answers[qid]).toBe('A');
    await page.getByRole('button', { name: 'Kết thúc phiên demo' }).click();
    await page.getByRole('button', { name: 'Kết thúc tại trình duyệt' }).click();
    await expect(page.getByText('Phiên demo đã kết thúc')).toBeVisible();
    const localId = (await readDraft(page)).localId;

    // 4. Mở lịch sử với lỗi giả lập: báo rõ, dữ liệu giữ nguyên.
    await page.goto('/history?preview=error');
    await expect(page.getByRole('heading', { name: 'Lỗi đọc lịch sử demo (kịch bản QA)' })).toBeVisible();
    await expect(page.getByText('Dữ liệu lưu thực tế được giữ nguyên.')).toBeVisible();
    await shot(page, round, 'WEB-025', 'history-error');

    // 5. Thử đọc lại: bài đã nộp không mất.
    await page.getByRole('button', { name: 'Thử đọc lại lịch sử' }).click();
    await expect(page.getByRole('heading', { name: 'Lịch sử phiên demo' })).toBeVisible();
    await expect(page.locator('.history-list')).toContainText(localId);
    await shot(page, round, 'WEB-025', 'history-recovered');

    const dump = await storageDump(page);
    expect(dump.toLowerCase()).not.toContain('access_token');
    expect(dump.toLowerCase()).not.toContain('refresh_token');

    test.info().annotations.push({
      type: 'evidence',
      description: `round-${round}/WEB-025-*.png`,
    });
  });
}
