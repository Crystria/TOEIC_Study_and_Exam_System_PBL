// @ts-check
/**
 * WEB-019 — Hết giờ tự kết thúc.
 * DEMO: fixture QA short-timer 15 giây.
 */
import { test, expect } from '@playwright/test';
import { shot, resetBrowser, storageDump } from './helpers.js';

const ROUNDS = [1, 2, 3];
const DRAFT_KEY = 'toeic.exam-demo.v1';

async function readDraft(page) {
  return page.evaluate((key) => {
    const raw = window.localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  }, DRAFT_KEY);
}

for (const round of ROUNDS) {
  test(`WEB-019 — Round ${round} — Hết giờ tự kết thúc`, async ({ page, context }) => {
    if (round > 1) await resetBrowser(page, context);

    await page.goto('/exam/full-test-01/prepare?mode=MOCK_TEST&scope=full&parts=1,2,3,4,5,6,7&preview=short-timer');
    await expect(page.getByRole('heading', { name: 'Chuẩn bị làm bài' })).toBeVisible();
    await page.getByText('Tôi đã kiểm tra chế độ và các Part').click();
    await page.getByText('Tôi đã dành đủ thời gian và không gian yên tĩnh').click();
    await page.getByText('Tôi đã chuẩn bị tai nghe hoặc loa').click();
    await page.getByRole('button', { name: /Kiểm tra chuẩn bị/ }).click();
    await expect(page.getByText('Lựa chọn hợp lệ trong bản demo.')).toBeVisible();
    await page.getByRole('button', { name: 'Bắt đầu phiên demo' }).click();
    await expect(page).toHaveURL(/\/exam\/full-test-01\/take\?local=local-exam-/);

    // Trả lời 1 câu trước khi hết giờ (draft đã lưu được chấm đúng ở đây = thân session).
    const qid = await page.locator('.player-question.is-current input').first().getAttribute('name');
    await page.locator('.player-question.is-current .player-option', { hasText: /^B/ }).click();
    await expect.poll(async () => (await readDraft(page))?.answers[qid]).toBe('B');
    await expect(page.locator('.player-progress-count')).toContainText('1 / 200');
    await shot(page, round, 'WEB-019', 'before-expire');

    // Chờ hết giờ: tự kết thúc.
    await expect(page.getByText('Đã hết thời gian làm bài'), { timeout: 25_000 }).toBeVisible();
    const expired = await readDraft(page);
    expect(expired.status).toBe('expired');
    expect(expired.answers[qid]).toBe('B'); // draft đã lưu được giữ nguyên
    await expect(page.locator('.player-closed')).toBeVisible();
    await expect(page.locator('.player-options')).toHaveCount(0);

    // Thử sửa: không còn control đáp án.
    expect(await page.locator('.player-question input').count()).toBe(0);
    await shot(page, round, 'WEB-019', 'expired');

    // Xem kết quả: trạng thái Hết giờ cục bộ, đáp án đã lưu giữ nguyên.
    await page.getByRole('button', { name: 'Xem thông tin phiên' }).click();
    await expect(page).toHaveURL(/\/exam\/full-test-01\/result\?local=local-exam-/);
    await expect(page.getByRole('heading', { name: 'Thông tin phiên đã kết thúc' })).toBeVisible();
    await expect(page.getByText('Hết giờ cục bộ')).toBeVisible();
    await expect(page.locator('.result-count')).toContainText('1');
    await shot(page, round, 'WEB-019', 'result');

    const dump = await storageDump(page);
    expect(dump.toLowerCase()).not.toContain('access_token');
    expect(dump.toLowerCase()).not.toContain('refresh_token');

    test.info().annotations.push({
      type: 'evidence',
      description: `round-${round}/WEB-019-*.png`,
    });
  });
}
