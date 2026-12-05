// @ts-check
/**
 * WEB-020 — Bấm nộp nhiều lần.
 * DEMO: bấm kết thúc nhanh nhiều lần (double-click), reload sau khi kết thúc,
 * kiểm tra lịch sử chỉ có 1 bản ghi cho attempt.
 */
import { test, expect } from '@playwright/test';
import { shot, resetBrowser, storageDump } from './helpers.js';

const ROUNDS = [1, 2, 3];
const TITLE = 'TOEIC toàn diện 01';
const DRAFT_KEY = 'toeic.exam-demo.v1';
const HISTORY_KEY = 'toeic.exam-demo-history.v1';

async function readDraft(page) {
  return page.evaluate((key) => {
    const raw = window.localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  }, DRAFT_KEY);
}

async function readHistoryCount(page, localId) {
  return page.evaluate(([key, id]) => {
    const raw = window.localStorage.getItem(key);
    if (!raw) return 0;
    const history = JSON.parse(raw);
    return history.sessions.filter((s) => s.localId === id).length;
  }, [HISTORY_KEY, localId]);
}

for (const round of ROUNDS) {
  test(`WEB-020 — Round ${round} — Bấm nộp nhiều lần`, async ({ page, context }) => {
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
    await page.locator('.player-question.is-current .player-option', { hasText: /^D/ }).click();
    await expect.poll(async () => (await readDraft(page))?.answers[qid]).toBe('D');

    // 1. Bấm "Kết thúc phiên demo" để mở dialog xác nhận.
    // (Dialog là modal và chặn click vào nút nền — đúng thiết kế chống nộp trùng.)
    await page.getByRole('button', { name: 'Kết thúc phiên demo' }).click();
    await expect(page.getByRole('dialog', { name: 'Kết thúc phiên demo?' })).toBeVisible();

    // 2. Bấm xác nhận kết thúc nhiều lần (double-click nhanh).
    const confirmButton = page.getByRole('button', { name: 'Kết thúc tại trình duyệt' });
    await confirmButton.dblclick();
    await expect(page.getByText('Phiên demo đã kết thúc')).toBeVisible();
    await shot(page, round, 'WEB-020', 'ended-once');

    const draft1 = await readDraft(page);
    expect(draft1.status).toBe('ended');
    expect(draft1.answers[qid]).toBe('D');
    const localId = draft1.localId;
    await expect.poll(() => readHistoryCount(page, localId)).toBe(1);

    // 3. Reload sau khi có kết quả: không đổi, không nhân bản.
    await page.reload();
    await expect(page).toHaveURL(/\/exam\/full-test-01\/take\?local=local-exam-/);
    const draft2 = await readDraft(page);
    expect(draft2.localId).toBe(localId);
    expect(draft2.status).toBe('ended');
    expect(draft2.answers[qid]).toBe('D');
    expect(draft2.revision).toBe(draft1.revision);
    await expect.poll(() => readHistoryCount(page, localId)).toBe(1);

    // 4. Lịch sử: đúng 1 bản ghi cho attempt này.
    await page.goto('/history');
    await expect(page.getByRole('heading', { name: 'Lịch sử phiên demo' })).toBeVisible();
    await expect(page.getByText('1 phiên phù hợp · 1 phiên demo đã lưu')).toBeVisible();
    await expect(page.locator('.history-list')).toContainText(localId);
    await shot(page, round, 'WEB-020', 'history-one');

    const dump = await storageDump(page);
    expect(dump.toLowerCase()).not.toContain('access_token');
    expect(dump.toLowerCase()).not.toContain('refresh_token');

    test.info().annotations.push({
      type: 'evidence',
      description: `round-${round}/WEB-020-*.png`,
    });
  });
}
