// @ts-check
/**
 * WEB-015 — Mất mạng khi lưu đáp án.
 * Môi trường: DEMO (lưu cục bộ localStorage; không gửi server nên offline không tạo lỗi mạng).
 * Kiểm chứng: không báo đã lưu giả lên server, đáp án đã xác nhận trước đó không mất,
 * sau khi kết nối lại đáp án vẫn đúng, không cần retry giả.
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

async function gotoQuestion(page, n) {
  await page.locator(`.player-map button[aria-label^="Câu ${n},"]`).click();
  await expect(page.locator('.player-section-bar')).toContainText(
    `Câu ${n} · vị trí ${n}/200`,
  );
}

for (const round of ROUNDS) {
  test(`WEB-015 — Round ${round} — Mất mạng khi lưu đáp án`, async ({ page, context }) => {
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

    // 1. Đáp án đã xác nhận trước khi mất mạng (câu 1 = B).
    const qid1 = await page
      .locator('.player-question.is-current input')
      .first()
      .getAttribute('name');
    await page.locator('.player-question.is-current .player-option', { hasText: /^B/ }).click();
    await expect
      .poll(async () => (await readDraft(page))?.answers[qid1])
      .toBe('B');
    await expect(page.locator('.player-progress-count')).toContainText('1 / 200');

    // 2. Ngắt mạng rồi chọn đáp án (câu 2 = C).
    await context.setOffline(true);
    await gotoQuestion(page, 2);
    const qid2 = await page
      .locator('.player-question.is-current input')
      .first()
      .getAttribute('name');
    await page.locator('.player-question.is-current .player-option', { hasText: /^C/ }).click();
    await expect(
      page.locator('.player-question.is-current .player-option.is-selected', { hasText: /^C/ }),
    ).toBeVisible();
    // Demo lưu cục bộ đồng bộ: localStorage cập nhật ngay cả khi offline,
    // UI ghi rõ "chưa gửi lên server" (không báo đã lưu giả lên server).
    // Chỉ kiểm tra file test (không sửa code web): tránh strict-mode vì câu này
    // xuất hiện ở 2 chỗ, nên dùng vùng trạng thái lưu cụ thể.
    await expect
      .poll(async () => (await readDraft(page))?.answers[qid2])
      .toBe('C');
    await expect(page.locator('.player-save-state')).toContainText('chưa gửi lên server');
    await expect(page.getByText('Chưa lưu được bản nháp mới nhất.')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Thử lưu lại bản nháp' })).toHaveCount(0);
    await expect(page.locator('.player-progress-count')).toContainText('2 / 200');
    await shot(page, round, 'WEB-015', 'offline-saved');

    // 3. Kết nối lại: đáp án trước đó không mất, đáp án offline vẫn đúng.
    await context.setOffline(false);
    await gotoQuestion(page, 1);
    await expect(
      page.locator('.player-question.is-current .player-option.is-selected', { hasText: /^B/ }),
    ).toBeVisible();
    await gotoQuestion(page, 2);
    await expect(
      page.locator('.player-question.is-current .player-option.is-selected', { hasText: /^C/ }),
    ).toBeVisible();

    const draft = await readDraft(page);
    expect(draft.answers[qid1]).toBe('B');
    expect(draft.answers[qid2]).toBe('C');
    await expect(page.locator('.player-progress-count')).toContainText('2 / 200');
    await shot(page, round, 'WEB-015', 'reconnected');

    const dump = await storageDump(page);
    expect(dump.toLowerCase()).not.toContain('access_token');
    expect(dump.toLowerCase()).not.toContain('refresh_token');

    test.info().annotations.push({
      type: 'evidence',
      description: `round-${round}/WEB-015-*.png`,
    });
  });
}
