// @ts-check
/**
 * WEB-026 — E2E web bằng API thật (EX-05).
 * Yêu cầu: API thật, không dùng demo/mock để kết luận.
 * Môi trường hiện tại: DEMO → test này phải FAIL ở các điểm yêu cầu API thật,
 * để ghi nhận trung thực (không kết luận EX-05 bằng demo).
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
  test(`WEB-026 — Round ${round} — E2E web bằng API thật`, async ({ page, context }) => {
    if (round > 1) await resetBrowser(page, context);

    // 1. Login (demo). Yêu cầu API thật: phải có token phiên.
    await page.goto('/login');
    await page.locator('#email').fill(`qa.web026.round${round}@example.test`);
    await page.locator('#password').fill('DemoTest123');
    await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
    await expect(page.getByText('Thông tin đã hợp lệ.')).toBeVisible();
    await shot(page, round, 'WEB-026', 'login-demo');
    // Yêu cầu API thật: phiên phải có cookie toeic_web_*.
    const cookies = await context.cookies();
    expect(cookies.filter((c) => c.name.startsWith('toeic_web_')).length).toBeGreaterThan(0);

    // 2. Chọn đề → start (demo cục bộ).
    await page.getByRole('link', { name: `Xem chi tiết: ${TITLE}` }).click();
    await page.getByRole('button', { name: /Tiếp tục chuẩn bị/ }).click();
    await page.getByText('Tôi đã kiểm tra chế độ và các Part').click();
    await page.getByText('Tôi đã dành đủ thời gian và không gian yên tĩnh').click();
    await page.getByText('Tôi đã chuẩn bị tai nghe hoặc loa').click();
    await page.getByRole('button', { name: /Kiểm tra chuẩn bị/ }).click();
    await page.getByRole('button', { name: 'Bắt đầu phiên demo' }).click();
    await expect(page).toHaveURL(/\/exam\/full-test-01\/take\?local=local-exam-/);

    // 3. Trả lời, đổi/xóa, xác nhận lưu.
    const qid = await page.locator('.player-question.is-current input').first().getAttribute('name');
    await page.locator('.player-question.is-current .player-option', { hasText: /^A/ }).click();
    await expect.poll(async () => (await readDraft(page))?.answers[qid]).toBe('A');
    await page.locator('.player-question.is-current .player-option', { hasText: /^B/ }).click();
    await expect.poll(async () => (await readDraft(page))?.answers[qid]).toBe('B');
    await page.getByRole('button', { name: 'Xóa lựa chọn câu 1' }).click();
    await expect.poll(async () => (await readDraft(page))?.answers[qid]).toBeUndefined();
    await page.locator('.player-question.is-current .player-option', { hasText: /^C/ }).click();
    await expect.poll(async () => (await readDraft(page))?.answers[qid]).toBe('C');
    // Yêu cầu API thật: draft phải có attemptId phía server.
    const draft = await readDraft(page);
    expect(draft.attemptId).toBeTruthy();

    // 4. Nộp → kết quả → lịch sử/review.
    await page.getByRole('button', { name: 'Kết thúc phiên demo' }).click();
    await page.getByRole('button', { name: 'Kết thúc tại trình duyệt' }).click();
    await expect(page.getByText('Phiên demo đã kết thúc')).toBeVisible();
    await page.getByRole('button', { name: 'Xem thông tin phiên' }).click();
    await expect(page.getByRole('heading', { name: 'Thông tin phiên đã kết thúc' })).toBeVisible();
    // Yêu cầu API thật: phải có điểm server, không được là "Chưa có kết quả chấm từ server".
    await expect(page.getByText('Chưa có kết quả chấm từ server.')).toHaveCount(0);
    await page.goto('/history');
    await expect(page.getByRole('heading', { name: 'Lịch sử phiên demo' })).toBeVisible();
    await shot(page, round, 'WEB-026', 'history');

    const dump = await storageDump(page);
    expect(dump.toLowerCase()).not.toContain('access_token');

    test.info().annotations.push({
      type: 'evidence',
      description: `round-${round}/WEB-026-*.png`,
    });
  });
}
