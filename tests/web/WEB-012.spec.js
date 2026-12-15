// @ts-check
/**
 * WEB-012 — Xóa đáp án đã chọn.
 * Môi trường: DEMO (phiên cục bộ, lưu localStorage).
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
  test(`WEB-012 — Round ${round} — Xóa đáp án đã chọn`, async ({ page, context }) => {
    if (round > 1) await resetBrowser(page, context);

    await page.goto('/exam');
    await page.getByRole('link', { name: `Xem chi tiết: ${TITLE}` }).click();
    await page.getByRole('button', { name: /Tiếp tục chuẩn bị/ }).click();
    await page.getByText('Tôi đã kiểm tra chế độ và các Part').click();
    await page.getByText('Tôi đã dành đủ thời gian và không gian yên tĩnh').click();
    await page.getByText('Tôi đã chuẩn bị tai nghe hoặc loa').click();
    await page.getByRole('button', { name: /Kiểm tra chuẩn bị/ }).click();
    await expect(page.getByText('Lựa chọn hợp lệ trong bản demo.')).toBeVisible();
    await page.getByRole('button', { name: 'Bắt đầu phiên demo' }).click();
    await expect(page).toHaveURL(/\/exam\/full-test-01\/take\?local=local-exam-/);
    await expect(page.locator('.player-section-bar')).toContainText('Câu 1 · vị trí 1/200');

    const qid = await page
      .locator('.player-question.is-current input[value="B"]')
      .getAttribute('name');
    expect(qid).toBeTruthy();

    // 1. Chọn và chờ lưu.
    await page.locator('.player-question.is-current .player-option', { hasText: /^B/ }).click();
    await expect
      .poll(async () => (await readDraft(page))?.answers[qid])
      .toBe('B');
    await expect(page.locator('.player-progress-count')).toContainText('1 / 200');
    await shot(page, round, 'WEB-012', 'selected-B');

    // 2. Dùng thao tác bỏ chọn/xóa của UI.
    await expect(
      page.getByRole('button', { name: 'Xóa lựa chọn câu 1' }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Xóa lựa chọn câu 1' }).click();

    // 3. Quay lại câu: câu trở về chưa trả lời, không còn đánh dấu đáp án cũ.
    await page.getByRole('button', { name: 'Câu tiếp' }).click();
    await expect(page.locator('.player-section-bar')).toContainText('Câu 2 · vị trí 2/200');
    await page.getByRole('button', { name: 'Câu trước' }).click();
    await expect(page.locator('.player-section-bar')).toContainText('Câu 1 · vị trí 1/200');

    await expect(
      page.locator('.player-question.is-current .player-option.is-selected'),
    ).toHaveCount(0);
    await expect(
      page.locator('.player-question.is-current input:checked'),
    ).toHaveCount(0);
    await expect(page.locator('.player-progress-count')).toContainText('0 / 200');

    const draft = await readDraft(page);
    expect(draft.answers[qid]).toBeUndefined();
    // Không báo lỗi lưu.
    await expect(page.getByText('Chưa lưu được bản nháp mới nhất.')).toHaveCount(0);
    await shot(page, round, 'WEB-012', 'cleared');

    const dump = await storageDump(page);
    expect(dump.toLowerCase()).not.toContain('access_token');
    expect(dump.toLowerCase()).not.toContain('refresh_token');

    test.info().annotations.push({
      type: 'evidence',
      description: `round-${round}/WEB-012-*.png`,
    });
  });
}
