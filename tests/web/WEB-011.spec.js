// @ts-check
/**
 * WEB-011 — Chọn và đổi đáp án.
 * Môi trường: DEMO (phiên cục bộ, lưu localStorage).
 * Mỗi round là một context sạch, có evidence riêng.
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
  test(`WEB-011 — Round ${round} — Chọn và đổi đáp án`, async ({ page, context }) => {
    if (round > 1) await resetBrowser(page, context);

    // 1. Vào phiên Full Test (như WEB-009).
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

    // Lấy questionId của câu 1 từ radio (name = question.id).
    const radioA = page.locator('.player-question.is-current input[value="A"]');
    const qid = await radioA.getAttribute('name');
    expect(qid).toBeTruthy();

    // 2. Chọn A ở câu 1.
    await page.locator('.player-question.is-current .player-option', { hasText: /^A/ }).click();
    await expect(
      page.locator('.player-question.is-current .player-option.is-selected', { hasText: /^A/ }),
    ).toBeVisible();

    // Chờ lưu: localStorage phải có A, UI khớp dữ liệu.
    await expect
      .poll(async () => {
        const draft = await readDraft(page);
        return draft?.answers[qid];
      })
      .toBe('A');
    // Không báo lỗi lưu.
    await expect(page.getByText('Chưa lưu được bản nháp mới nhất.')).toHaveCount(0);
    await expect(page.locator('.player-progress-count')).toContainText('1 / 200');
    await shot(page, round, 'WEB-011', 'selected-A');

    // 3. Đổi sang B.
    await page.locator('.player-question.is-current .player-option', { hasText: /^B/ }).click();
    await expect(
      page.locator('.player-question.is-current .player-option.is-selected', { hasText: /^B/ }),
    ).toBeVisible();
    // Chỉ B được chọn, A không còn is-selected.
    await expect(
      page.locator('.player-question.is-current .player-option.is-selected'),
    ).toHaveCount(1);

    // Chờ lưu: localStorage phải là B (A không còn là lựa chọn cuối).
    await expect
      .poll(async () => {
        const draft = await readDraft(page);
        return draft?.answers[qid];
      })
      .toBe('B');
    await expect(page.locator('.player-progress-count')).toContainText('1 / 200');
    await shot(page, round, 'WEB-011', 'changed-B');

    // 4. Sang câu khác rồi quay lại.
    await page.getByRole('button', { name: 'Câu tiếp' }).click();
    await expect(page.locator('.player-section-bar')).toContainText('Câu 2 · vị trí 2/200');
    await page.getByRole('button', { name: 'Câu trước' }).click();
    await expect(page.locator('.player-section-bar')).toContainText('Câu 1 · vị trí 1/200');

    // Quay về câu 1: chỉ B được chọn (UI).
    await expect(
      page.locator('.player-question.is-current .player-option.is-selected', { hasText: /^B/ }),
    ).toBeVisible();
    await expect(
      page.locator('.player-question.is-current .player-option.is-selected'),
    ).toHaveCount(1);
    await expect(
      page.locator('.player-question.is-current input[value="B"]'),
    ).toBeChecked();

    // Dữ liệu lưu vẫn là B — UI và dữ liệu khớp nhau.
    const draft = await readDraft(page);
    expect(draft.answers[qid]).toBe('B');
    await shot(page, round, 'WEB-011', 'returned-B');

    // 5. Reload để kiểm thêm độ bền (không thuộc bắt buộc nhưng khớp ý "chờ lưu").
    await page.reload();
    await expect(
      page.locator('.player-question.is-current .player-option.is-selected', { hasText: /^B/ }),
    ).toBeVisible();
    const draftAfterReload = await readDraft(page);
    expect(draftAfterReload.answers[qid]).toBe('B');

    // 6. Không có token phiên thật (demo).
    const dump = await storageDump(page);
    expect(dump.toLowerCase()).not.toContain('access_token');
    expect(dump.toLowerCase()).not.toContain('refresh_token');

    test.info().annotations.push({
      type: 'evidence',
      description: `round-${round}/WEB-011-*.png`,
    });
  });
}
