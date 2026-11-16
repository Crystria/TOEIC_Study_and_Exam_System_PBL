// @ts-check
/**
 * WEB-022 — Lịch sử, điểm và lời giải sau nộp.
 * DEMO: lịch sử cục bộ; chưa chấm server nên điểm/Lời giải theo đúng thiết kế demo.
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
  test(`WEB-022 — Round ${round} — Lịch sử, điểm và lời giải sau nộp`, async ({ page, context }) => {
    if (round > 1) await resetBrowser(page, context);

    // Nộp 2 câu: 1 Listening (câu 1) + 1 Reading (câu 101).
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

    const qid1 = await page.locator('.player-question.is-current input').first().getAttribute('name');
    await page.locator('.player-question.is-current .player-option', { hasText: /^A/ }).click();
    await expect.poll(async () => (await readDraft(page))?.answers[qid1]).toBe('A');

    await page.locator('.player-map button[aria-label^="Câu 101,"]').click();
    await expect(page.locator('.player-section-bar')).toContainText('Câu 101 · vị trí 101/200');
    const qid101 = await page.locator('.player-question.is-current input').first().getAttribute('name');
    await page.locator('.player-question.is-current .player-option', { hasText: /^B/ }).click();
    await expect.poll(async () => (await readDraft(page))?.answers[qid101]).toBe('B');
    await expect(page.locator('.player-progress-count')).toContainText('2 / 200');

    await page.getByRole('button', { name: 'Kết thúc phiên demo' }).click();
    await page.getByRole('button', { name: 'Kết thúc tại trình duyệt' }).click();
    await expect(page.getByText('Phiên demo đã kết thúc')).toBeVisible();
    const localId = (await readDraft(page)).localId;

    // Mở lịch sử và chọn attempt vừa nộp.
    await page.goto('/history');
    await expect(page.getByRole('heading', { name: 'Lịch sử phiên demo' })).toBeVisible();
    await expect(page.locator('.history-list')).toContainText('TOEIC toàn diện 01');
    await expect(page.locator('.history-list')).toContainText('2/200 câu có lựa chọn · 198 bỏ trống');
    await expect(page.locator('.history-list')).toContainText(localId);
    await page.getByRole('link', { name: 'Thông tin phiên' }).click();
    await expect(page).toHaveURL(/\/result\?local=local-exam-/);
    await expect(page.getByRole('heading', { name: 'Thông tin phiên đã kết thúc' })).toBeVisible();
    await expect(page.locator('.result-count')).toContainText('2');
    await expect(page.getByText('Chưa có kết quả chấm từ server.')).toBeVisible();
    await expect(page.locator('.result-counts')).toContainText('Chưa được chấm');
    await shot(page, round, 'WEB-022', 'history-result');

    // Xem lại: lựa chọn khớp bài đã nộp; chưa có đáp án đúng/lời giải (demo chưa chấm).
    await page.getByRole('link', { name: 'Xem lại phiên này' }).click();
    await expect(page).toHaveURL(/\/review\?local=local-exam-/);
    await expect(page.getByText('Phiên này chưa được server chấm.')).toBeVisible();
    await expect(page.getByText('Chưa có đáp án đúng, transcript hoặc lời giải')).toBeVisible();
    await expect(page.locator('.review-answer-summary').first()).toContainText('Lựa chọn đã lưu: A');
    // HTML đã có thuộc tính disabled; Playwright toBeDisabled không nhận cho <option> nên kiểm attribute trực tiếp.
    await expect(page.getByRole('option', { name: /Đúng · chưa chấm/ })).toHaveAttribute('disabled');
    await expect(page.getByRole('option', { name: /Sai · chưa chấm/ })).toHaveAttribute('disabled');
    await shot(page, round, 'WEB-022', 'review');

    // Kiểm câu Reading (101) cũng khớp.
    await page.locator('.review-map-grid button', { hasText: /^101$/ }).click();
    await expect(page.locator('.review-answer-summary').first()).toContainText('Lựa chọn đã lưu: B');

    const dump = await storageDump(page);
    expect(dump.toLowerCase()).not.toContain('access_token');
    expect(dump.toLowerCase()).not.toContain('refresh_token');

    test.info().annotations.push({
      type: 'evidence',
      description: `round-${round}/WEB-022-*.png`,
    });
  });
}
