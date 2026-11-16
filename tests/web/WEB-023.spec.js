// @ts-check
/**
 * WEB-023 — Lịch sử rỗng và phân trang.
 * DEMO: lịch sử cục bộ. Dùng context sạch để kiểm rỗng; tạo fixture 9 phiên hợp lệ
 * tại localStorage (đang lưu tối đa 30) để kiểm phân trang 8/trang theo UI thật.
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

for (const round of ROUNDS) {
  test(`WEB-023 — Round ${round} — Lịch sử rỗng và phân trang`, async ({ page, context }) => {
    if (round > 1) await resetBrowser(page, context);

    // 1. User chưa có bài nộp → trạng thái rỗng rõ ràng.
    await page.goto('/history');
    await expect(page.getByRole('heading', { name: 'Lịch sử phiên demo' })).toBeVisible();
    await expect(page.getByText('Chưa có phiên demo đã kết thúc')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Chọn đề để xem thử' })).toBeVisible();
    await shot(page, round, 'WEB-023', 'empty');

    // 2. Tạo 1 phiên thật để lấy mẫu hợp lệ (đã kết thúc).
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
    await page.getByRole('button', { name: 'Kết thúc phiên demo' }).click();
    await page.getByRole('button', { name: 'Kết thúc tại trình duyệt' }).click();
    await expect(page.getByText('Phiên demo đã kết thúc')).toBeVisible();
    const realLocalId = (await readDraft(page)).localId;

    // Tạo fixture 9 phiên hợp lệ bằng cách clone bản ghi đã kết thúc (chỉ đổi localId).
    await page.evaluate(({ historyKey, realId }) => {
      const raw = window.localStorage.getItem(historyKey);
      const history = JSON.parse(raw);
      const template = history.sessions.find((s) => s.localId === realId);
      const sessions = [template];
      for (let i = 2; i <= 9; i += 1) {
        const clone = JSON.parse(JSON.stringify(template));
        clone.localId = `local-exam-pagination-${String(i).padStart(2, '0')}`;
        sessions.push(clone);
      }
      window.localStorage.setItem(
        historyKey,
        JSON.stringify({ schemaVersion: 1, source: 'local-demo', sessions }),
      );
    }, { historyKey: HISTORY_KEY, realId: realLocalId });
    await shot(page, round, 'WEB-023', 'seeded-9');

    // 3. Phân trang: 9 phiên, 8/trang.
    await page.goto('/history');
    await expect(page.getByRole('heading', { name: 'Lịch sử phiên demo' })).toBeVisible();
    await expect(page.getByText('9 phiên phù hợp · 9 phiên demo đã lưu')).toBeVisible();
    await expect(page.locator('.history-list > li')).toHaveCount(8);
    await expect(page.getByText('Trang 1 / 2')).toBeVisible();
    const page1Ids = await page.locator('.result-local-id').allTextContents();
    expect(new Set(page1Ids).size).toBe(8); // không lặp trong trang 1
    await shot(page, round, 'WEB-023', 'page-1');

    await page.getByRole('button', { name: 'Trang sau' }).click();
    await expect(page.getByText('Trang 2 / 2')).toBeVisible();
    await expect(page.locator('.history-list > li')).toHaveCount(1);
    const page2Ids = await page.locator('.result-local-id').allTextContents();
    expect(page2Ids).toHaveLength(1);
    expect(page1Ids).not.toContain(page2Ids[0]); // không lặp giữa các trang
    await shot(page, round, 'WEB-023', 'page-2');

    await page.getByRole('button', { name: 'Trang trước' }).click();
    await expect(page.getByText('Trang 1 / 2')).toBeVisible();
    await expect(page.locator('.history-list > li')).toHaveCount(8);

    const dump = await storageDump(page);
    expect(dump.toLowerCase()).not.toContain('access_token');
    expect(dump.toLowerCase()).not.toContain('refresh_token');

    test.info().annotations.push({
      type: 'evidence',
      description: `round-${round}/WEB-023-*.png`,
    });
  });
}
