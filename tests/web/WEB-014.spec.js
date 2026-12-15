// @ts-check
/**
 * WEB-014 — Reload khôi phục draft.
 * Môi trường: DEMO (draft trong localStorage).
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

async function timerSeconds(page) {
  const text = (await page.locator('[role="timer"] strong').textContent()) ?? '';
  const match = text.trim().match(/^(?:(\d{2}):)?(\d{2}):(\d{2})$/);
  if (!match) return null;
  return Number(match[1] ?? 0) * 3600 + Number(match[2]) * 60 + Number(match[3]);
}

for (const round of ROUNDS) {
  test(`WEB-014 — Round ${round} — Reload khôi phục draft`, async ({ page, context }) => {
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

    // 1. Lưu vài đáp án và xác nhận đã lưu (demo: localStorage).
    const plan = [[1, 'B'], [2, 'C'], [3, 'D']];
    const expected = {};
    for (const [n, option] of plan) {
      await page.locator(`.player-map button[aria-label^="Câu ${n},"]`).click();
      await expect(page.locator('.player-section-bar')).toContainText(
        `Câu ${n} · vị trí ${n}/200`,
      );
      const qid = await page
        .locator('.player-question.is-current input')
        .first()
        .getAttribute('name');
      expected[qid] = option;
      await page
        .locator('.player-question.is-current .player-option', { hasText: new RegExp(`^${option}`) })
        .click();
      await expect
        .poll(async () => (await readDraft(page))?.answers[qid])
        .toBe(option);
    }
    await expect(page.locator('.player-progress-count')).toContainText('3 / 200');

    // Bản ghi trước reload.
    const before = await readDraft(page);
    expect(before.status).toBe('in-progress');
    const beforeSeconds = await timerSeconds(page);
    expect(beforeSeconds).not.toBeNull();
    await shot(page, round, 'WEB-014', 'before-reload');

    // 2. Reload trang thi.
    await page.reload();
    await expect(page).toHaveURL(/\/exam\/full-test-01\/take\?local=local-exam-/);
    await expect(page.locator('.player-section-bar')).toContainText('Câu 3 · vị trí 3/200');

    // 3. Khôi phục cùng attempt, đáp án và deadline; không tạo bài mới.
    const after = await readDraft(page);
    expect(after.localId).toBe(before.localId);
    expect(after.testId).toBe(before.testId);
    expect(after.status).toBe('in-progress');
    expect(after.deadlineAt).toBe(before.deadlineAt); // không reset thời gian
    expect(after.startedAt).toBe(before.startedAt);
    for (const [qid, option] of Object.entries(expected)) {
      expect(after.answers[qid]).toBe(option);
    }
    await expect(page.locator('.player-progress-count')).toContainText('3 / 200');

    // Đồng hồ vẫn đếm từ cùng deadline (giảm so với trước reload, không về 02:00:00).
    const afterSeconds = await timerSeconds(page);
    expect(afterSeconds).not.toBeNull();
    expect(afterSeconds).toBeLessThan(beforeSeconds);
    expect(afterSeconds).toBeGreaterThan(119 * 60 - 60);

    // UI khôi phục đáp án câu hiện tại (câu 3 = D).
    await expect(
      page.locator('.player-question.is-current .player-option.is-selected', { hasText: /^D/ }),
    ).toBeVisible();
    await shot(page, round, 'WEB-014', 'after-reload');

    // Không báo lỗi lưu, không có token thật.
    await expect(page.getByText('Chưa lưu được bản nháp mới nhất.')).toHaveCount(0);
    const dump = await storageDump(page);
    expect(dump.toLowerCase()).not.toContain('access_token');
    expect(dump.toLowerCase()).not.toContain('refresh_token');

    test.info().annotations.push({
      type: 'evidence',
      description: `round-${round}/WEB-014-*.png`,
    });
  });
}
