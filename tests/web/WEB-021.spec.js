// @ts-check
/**
 * WEB-021 — Không xem lời giải trước nộp.
 * DEMO: thử mở trực tiếp result/review khi session còn in-progress.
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
  test(`WEB-021 — Round ${round} — Không xem lời giải trước nộp`, async ({ page, context }) => {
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

    const qid = await page.locator('.player-question.is-current input').first().getAttribute('name');
    await page.locator('.player-question.is-current .player-option', { hasText: /^A/ }).click();
    await expect.poll(async () => (await readDraft(page))?.answers[qid]).toBe('A');
    const takeUrl = page.url();
    const localId = (await readDraft(page)).localId;
    await shot(page, round, 'WEB-021', 'in-progress');

    // 1. Thử mở trang result trực tiếp.
    await page.goto(`/exam/full-test-01/result?local=${localId}`);
    await expect(page.getByRole('heading', { name: 'Phiên demo chưa kết thúc' })).toBeVisible();
    await expect(page.getByText('Không cung cấp đáp án hoặc lời giải trong khi làm.')).toBeVisible();
    await expect(page.getByText(/Đáp án đúng/)).toHaveCount(0);
    await expect(page.getByText(/Lời giải minh họa/)).toHaveCount(0);
    await shot(page, round, 'WEB-021', 'result-blocked');

    // 2. Thử mở trang review trực tiếp.
    await page.goto(`/exam/full-test-01/review?local=${localId}`);
    await expect(page.getByRole('heading', { name: 'Phiên demo chưa kết thúc' })).toBeVisible();
    await expect(page.getByText(/Đáp án đúng/)).toHaveCount(0);
    await expect(page.getByText(/Lời giải minh họa/)).toHaveCount(0);
    await shot(page, round, 'WEB-021', 'review-blocked');

    // 3. Quay lại trang làm bài: đáp án không bị đổi bởi điều hướng.
    await page.goto(takeUrl);
    await expect(page.locator('.player-section-bar')).toContainText('Câu 1 · vị trí 1/200');
    await expect(
      page.locator('.player-question.is-current .player-option.is-selected', { hasText: /^A/ }),
    ).toBeVisible();
    const draft = await readDraft(page);
    expect(draft.status).toBe('in-progress');
    expect(draft.answers[qid]).toBe('A');

    const dump = await storageDump(page);
    expect(dump.toLowerCase()).not.toContain('access_token');
    expect(dump.toLowerCase()).not.toContain('refresh_token');

    test.info().annotations.push({
      type: 'evidence',
      description: `round-${round}/WEB-021-*.png`,
    });
  });
}
