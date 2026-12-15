// @ts-check
/**
 * WEB-018 — Nộp bài có câu bỏ trống.
 * DEMO: chỉ trả lời 2/200 câu rồi kết thúc.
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
  test(`WEB-018 — Round ${round} — Nộp bài có câu bỏ trống`, async ({ page, context }) => {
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

    // Chỉ trả lời 2 câu (còn 198 câu bỏ trống).
    const qid1 = await page.locator('.player-question.is-current input').first().getAttribute('name');
    await page.locator('.player-question.is-current .player-option', { hasText: /^A/ }).click();
    await expect.poll(async () => (await readDraft(page))?.answers[qid1]).toBe('A');
    await page.getByRole('button', { name: 'Câu tiếp' }).click();
    const qid2 = await page.locator('.player-question.is-current input').first().getAttribute('name');
    await page.locator('.player-question.is-current .player-option', { hasText: /^B/ }).click();
    await expect.poll(async () => (await readDraft(page))?.answers[qid2]).toBe('B');
    await expect(page.locator('.player-progress-count')).toContainText('2 / 200');
    await expect(page.locator('.player-map-stats')).toContainText('198 chưa trả lời');

    // Nộp.
    await page.getByRole('button', { name: 'Kết thúc phiên demo' }).click();
    await expect(page.getByRole('dialog', { name: 'Kết thúc phiên demo?' })).toBeVisible();
    await expect(page.getByText(/Còn 198 câu chưa trả lời/)).toBeVisible();
    await page.getByRole('button', { name: 'Kết thúc tại trình duyệt' }).click();
    await expect(page.getByText('Phiên demo đã kết thúc')).toBeVisible();
    // Câu bỏ trống bị khóa, không được tính như đã trả lời.
    await expect(page.getByText('Câu trả lời đã khóa. 2/200 câu có lựa chọn, 198 câu chưa trả lời.')).toBeVisible();
    await page.getByRole('button', { name: 'Xem thông tin phiên' }).click();
    await expect(page.getByRole('heading', { name: 'Thông tin phiên đã kết thúc' })).toBeVisible();
    await expect(page.locator('.result-count')).toContainText('2');
    await expect(page.locator('.result-counts')).toContainText('198 câu');
    await expect(page.locator('.result-counts')).toContainText('Chưa được chấm');
    await shot(page, round, 'WEB-018', 'result-with-empty');

    const draft = await readDraft(page);
    expect(draft.status).toBe('ended');
    expect(Object.keys(draft.answers)).toHaveLength(2);

    const dump = await storageDump(page);
    expect(dump.toLowerCase()).not.toContain('access_token');
    expect(dump.toLowerCase()).not.toContain('refresh_token');

    test.info().annotations.push({
      type: 'evidence',
      description: `round-${round}/WEB-018-*.png`,
    });
  });
}
