// @ts-check
/**
 * WEB-016 — Đồng hồ qua reload/đổi giờ máy.
 * DEMO: dùng fixture QA short-timer (15 giây) do app cung cấp.
 * Kiểm: reload giữ nguyên deadline; chờ qua deadline thì hết hạn và khóa làm bài.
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

async function timerSeconds(page) {
  const text = (await page.locator('[role="timer"] strong').textContent()) ?? '';
  const match = text.trim().match(/^(?:(\d{2}):)?(\d{2}):(\d{2})$/);
  if (!match) return null;
  return Number(match[1] ?? 0) * 3600 + Number(match[2]) * 60 + Number(match[3]);
}

for (const round of ROUNDS) {
  test(`WEB-016 — Round ${round} — Đồng hồ qua reload/đổi giờ máy`, async ({ page, context }) => {
    if (round > 1) await resetBrowser(page, context);

    // 1. Vào trang chuẩn bị với fixture QA short-timer (15 giây).
    await page.goto('/exam/full-test-01/prepare?mode=MOCK_TEST&scope=full&parts=1,2,3,4,5,6,7&preview=short-timer');
    await expect(page.getByRole('heading', { name: 'Chuẩn bị làm bài' })).toBeVisible();
    await page.getByText('Tôi đã kiểm tra chế độ và các Part').click();
    await page.getByText('Tôi đã dành đủ thời gian và không gian yên tĩnh').click();
    await page.getByText('Tôi đã chuẩn bị tai nghe hoặc loa').click();
    await page.getByRole('button', { name: /Kiểm tra chuẩn bị/ }).click();
    await expect(page.getByText('Lựa chọn hợp lệ trong bản demo.')).toBeVisible();
    await page.getByRole('button', { name: 'Bắt đầu phiên demo' }).click();
    await expect(page).toHaveURL(/\/exam\/full-test-01\/take\?local=local-exam-/);

    // Ghi deadline (fixture QA 15 giây).
    const before = await readDraft(page);
    expect(before.qa).toBe('short-timer');
    expect(before.durationSeconds).toBe(15);
    expect(before.deadlineAt).toBe(before.startedAt + 15_000);
    const secondsBefore = await timerSeconds(page);
    expect(secondsBefore).not.toBeNull();
    expect(secondsBefore).toBeLessThanOrEqual(15);
    await shot(page, round, 'WEB-016', 'before');

    // 2. Reload: deadline không được kéo dài.
    await page.reload();
    await expect(page).toHaveURL(/\/exam\/full-test-01\/take\?local=local-exam-/);
    const afterReload = await readDraft(page);
    expect(afterReload.localId).toBe(before.localId);
    expect(afterReload.deadlineAt).toBe(before.deadlineAt);
    const secondsAfterReload = await timerSeconds(page);
    expect(secondsAfterReload).toBeLessThan(secondsBefore);
    await shot(page, round, 'WEB-016', 'after-reload');

    // 3. Chờ qua deadline: tự hết hạn, khóa đáp án.
    await expect(page.getByText('Đã hết thời gian làm bài'), { timeout: 25_000 }).toBeVisible();
    const expiredDraft = await readDraft(page);
    expect(expiredDraft.status).toBe('expired');
    expect(expiredDraft.endedAt).toBe(expiredDraft.deadlineAt);
    expect(expiredDraft.deadlineAt).toBe(before.deadlineAt);
    // Không nhận đáp án mới: khi hết hạn, UI chuyển sang panel đóng (không còn
    // fieldset đáp án để chọn), thay vì chỉ disabled.
    await expect(page.locator('.player-closed')).toBeVisible();
    await expect(page.locator('.player-options')).toHaveCount(0);
    await expect(page.locator('.player-question input')).toHaveCount(0);
    await shot(page, round, 'WEB-016', 'expired-locked');

    const dump = await storageDump(page);
    expect(dump.toLowerCase()).not.toContain('access_token');
    expect(dump.toLowerCase()).not.toContain('refresh_token');

    test.info().annotations.push({
      type: 'evidence',
      description: `round-${round}/WEB-016-*.png`,
    });
  });
}
