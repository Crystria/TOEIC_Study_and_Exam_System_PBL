// @ts-check
/**
 * WEB-017 — Nộp bài chủ động.
 * DEMO: "Kết thúc phiên demo" là tương đương nộp tại trình duyệt.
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
  test(`WEB-017 — Round ${round} — Nộp bài chủ động`, async ({ page, context }) => {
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

    // 1. Trả lời 2 câu.
    const qid1 = await page.locator('.player-question.is-current input').first().getAttribute('name');
    await page.locator('.player-question.is-current .player-option', { hasText: /^A/ }).click();
    await expect.poll(async () => (await readDraft(page))?.answers[qid1]).toBe('A');
    await page.getByRole('button', { name: 'Câu tiếp' }).click();
    const qid2 = await page.locator('.player-question.is-current input').first().getAttribute('name');
    await page.locator('.player-question.is-current .player-option', { hasText: /^B/ }).click();
    await expect.poll(async () => (await readDraft(page))?.answers[qid2]).toBe('B');
    await expect(page.locator('.player-progress-count')).toContainText('2 / 200');
    await shot(page, round, 'WEB-017', 'before-submit');

    // 2. Bấm nộp + xác nhận.
    await page.getByRole('button', { name: 'Kết thúc phiên demo' }).click();
    await expect(page.getByRole('dialog', { name: 'Kết thúc phiên demo?' })).toBeVisible();
    await page.getByRole('button', { name: 'Kết thúc tại trình duyệt' }).click();

    // 3. Mở kết quả: chuyển sang trạng thái không sửa được.
    await expect(page.getByText('Phiên demo đã kết thúc')).toBeVisible();
    await expect(page.locator('.player-options')).toHaveCount(0);
    await expect(page.locator('.player-question input')).toHaveCount(0);
    await page.getByRole('button', { name: 'Xem thông tin phiên' }).click();
    await expect(page).toHaveURL(/\/exam\/full-test-01\/result\?local=local-exam-/);
    await expect(page.getByRole('heading', { name: 'Thông tin phiên đã kết thúc' })).toBeVisible();
    await expect(page.getByText('Kết thúc thủ công')).toBeVisible();
    await expect(page.locator('.result-count')).toContainText('2');
    await expect(page.getByText('Chưa có kết quả chấm từ server.')).toBeVisible();
    await shot(page, round, 'WEB-017', 'result');

    // Draft đã đóng (ended), không còn mở để sửa.
    const draft = await readDraft(page);
    expect(draft.status).toBe('ended');
    expect(draft.answers[qid1]).toBe('A');
    expect(draft.answers[qid2]).toBe('B');

    const dump = await storageDump(page);
    expect(dump.toLowerCase()).not.toContain('access_token');
    expect(dump.toLowerCase()).not.toContain('refresh_token');

    test.info().annotations.push({
      type: 'evidence',
      description: `round-${round}/WEB-017-*.png`,
    });
  });
}
