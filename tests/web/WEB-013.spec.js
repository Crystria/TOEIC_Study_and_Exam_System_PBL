// @ts-check
/**
 * WEB-013 — Chuyển câu/Part giữ lựa chọn.
 * Môi trường: DEMO.
 * Đầu/cuối mỗi Part: P1 (1,6), P2 (7,31), P3 (32,70), P4 (71,100),
 *                     P5 (101,130), P6 (131,146), P7 (147,200).
 */
import { test, expect } from '@playwright/test';
import { shot, resetBrowser, storageDump } from './helpers.js';

const ROUNDS = [1, 2, 3];
const TITLE = 'TOEIC toàn diện 01';
const DRAFT_KEY = 'toeic.exam-demo.v1';

// [questionNumber, expectedOption]
const TARGETS = [
  [1, 'A'], [6, 'B'],
  [7, 'C'], [31, 'D'],
  [32, 'A'], [70, 'B'],
  [71, 'C'], [100, 'D'],
  [101, 'A'], [130, 'B'],
  [131, 'C'], [146, 'D'],
  [147, 'A'], [200, 'B'],
];

async function readDraft(page) {
  return page.evaluate((key) => {
    const raw = window.localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  }, DRAFT_KEY);
}

async function gotoQuestion(page, n) {
  await page.locator(`.player-map button[aria-label^="Câu ${n},"]`).click();
  await expect(page.locator('.player-section-bar')).toContainText(
    `Câu ${n} · vị trí ${n}/200`,
  );
}

async function answerCurrent(page, option) {
  await page
    .locator('.player-question.is-current .player-option', { hasText: new RegExp(`^${option}`) })
    .click();
}

for (const round of ROUNDS) {
  test(`WEB-013 — Round ${round} — Chuyển câu/Part giữ lựa chọn`, async ({ page, context }) => {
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

    // 1. Trả lời ở đầu/cuối mỗi Part, ghi lại questionId ↔ đáp án kỳ vọng.
    const expected = {};
    for (const [n, option] of TARGETS) {
      await gotoQuestion(page, n);
      const qid = await page
        .locator('.player-question.is-current input')
        .first()
        .getAttribute('name');
      expect(qid).toBeTruthy();
      expected[qid] = option;
      await answerCurrent(page, option);
      await expect
        .poll(async () => (await readDraft(page))?.answers[qid])
        .toBe(option);
      await expect(
        page.locator('.player-question.is-current .player-option.is-selected', {
          hasText: new RegExp(`^${option}`),
        }),
      ).toBeVisible();
    }
    await expect(page.locator('.player-progress-count')).toContainText('14 / 200');
    await shot(page, round, 'WEB-013', 'boundaries-answered');

    // 2. Điều hướng tiến/lùi: kiểm lại từng câu vẫn giữ nguyên chính xác.
    for (const [n, option] of [...TARGETS].reverse()) {
      await gotoQuestion(page, n);
      await expect(
        page.locator('.player-question.is-current .player-option.is-selected', {
          hasText: new RegExp(`^${option}`),
        }),
      ).toBeVisible();
    }

    // Kiểm Câu trước / Câu tiếp ở một biên Part (6 → 7 → 6).
    await gotoQuestion(page, 6);
    await page.getByRole('button', { name: 'Câu tiếp' }).click();
    await expect(page.locator('.player-section-bar')).toContainText('Câu 7 · vị trí 7/200');
    await page.getByRole('button', { name: 'Câu trước' }).click();
    await expect(page.locator('.player-section-bar')).toContainText('Câu 6 · vị trí 6/200');

    // 3. Toàn bộ 14 lựa chọn không bị chuyển sang câu khác hoặc mất.
    const draft = await readDraft(page);
    for (const [qid, option] of Object.entries(expected)) {
      expect(draft.answers[qid]).toBe(option);
    }
    expect(Object.keys(draft.answers)).toHaveLength(14);
    await expect(page.locator('.player-progress-count')).toContainText('14 / 200');
    await shot(page, round, 'WEB-013', 'all-retained');

    const dump = await storageDump(page);
    expect(dump.toLowerCase()).not.toContain('access_token');
    expect(dump.toLowerCase()).not.toContain('refresh_token');

    test.info().annotations.push({
      type: 'evidence',
      description: `round-${round}/WEB-013-*.png`,
    });
  });
}
