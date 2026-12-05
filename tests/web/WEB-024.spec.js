// @ts-check
/**
 * WEB-024 — URL kết quả của người khác.
 * DEMO: không có đăng nhập; kiểm cô lập bằng context sạch (người khác không có draft của A
 * thì không mở được result URL và không lộ lựa chọn/điểm).
 */
import { test, expect } from '@playwright/test';
import { shot, storageDump } from './helpers.js';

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
  test(`WEB-024 — Round ${round} — URL kết quả của người khác`, async ({ page, context, browser }) => {
    // Người A tạo và kết thúc phiên.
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
    const resultUrl = `/exam/full-test-01/result?local=${(await readDraft(page)).localId}`;
    await shot(page, round, 'WEB-024', 'user-a-result');

    // Người B: context sạch, không có phiên của A.
    const contextB = await browser.newContext();
    const pageB = await contextB.newPage();
    try {
      await pageB.goto(resultUrl);
      await expect(
        pageB.getByRole('heading', { name: 'Không tìm thấy phiên demo hợp lệ' }),
      ).toBeVisible();
      const bodyB = (await pageB.locator('body').innerText()) ?? '';
      // Không lộ lựa chọn của A, không lộ điểm.
      expect(bodyB).not.toContain('Lựa chọn đã lưu: A');
      expect(bodyB).not.toContain('Thông tin phiên đã kết thúc');
      expect(bodyB.toLowerCase()).not.toContain('access_token');
      await shot(pageB, round, 'WEB-024', 'user-b-blocked');
    } finally {
      await contextB.close();
    }

    // Kiểm soát: người A vẫn mở được của mình.
    await page.goto(resultUrl);
    await expect(page.getByRole('heading', { name: 'Thông tin phiên đã kết thúc' })).toBeVisible();

    const dump = await storageDump(page);
    expect(dump.toLowerCase()).not.toContain('access_token');
    expect(dump.toLowerCase()).not.toContain('refresh_token');

    test.info().annotations.push({
      type: 'evidence',
      description: `round-${round}/WEB-024-*.png`,
    });
  });
}
