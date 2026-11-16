// @ts-check
/**
 * WEB-010 — Ảnh và audio của câu Listening.
 * Môi trường: DEMO (media minh họa local).
 * Mỗi round là một context sạch, có evidence riêng.
 */
import { test, expect } from '@playwright/test';
import { shot, resetBrowser, storageDump } from './helpers.js';

const ROUNDS = [1, 2, 3];
const TITLE = 'TOEIC toàn diện 01';
const AUDIO_SEL = 'audio[aria-label="Audio minh họa nhóm câu"]';

for (const round of ROUNDS) {
  test(`WEB-010 — Round ${round} — Ảnh và audio câu Listening`, async ({ page, context }) => {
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

    // 2. Câu 1 (Part 1) có ảnh + audio, đúng nhóm.
    await expect(page.locator('.player-section-bar')).toContainText('Câu 1 · vị trí 1/200');
    const audio = page.locator(AUDIO_SEL);
    await expect(audio).toHaveCount(1);
    await expect(page.locator('audio')).toHaveCount(1); // không có player trùng.
    const status = page.locator('.player-audio-status');
    // Metadata tải được, độ dài > 0.
    await expect
      .poll(() => audio.evaluate((el) => (el.readyState >= 1 ? el.duration : NaN)), {
        timeout: 15_000,
      })
      .toBeGreaterThan(0);
    // Không tự phát.
    expect(await audio.evaluate((el) => el.paused)).toBe(true);
    await expect(status).toContainText(/Chọn Phát để nghe/);
    // Ảnh minh họa đọc được.
    const image = page.locator('figure.player-illustration img');
    await expect(image).toBeVisible();
    await expect
      .poll(() => image.evaluate((img) => img.naturalWidth), { timeout: 15_000 })
      .toBeGreaterThan(0);
    await shot(page, round, 'WEB-010', 'media-audio');

    // 3. Phát bằng nút hỗ trợ "Nghe lại từ đầu".
    await page.getByRole('button', { name: 'Nghe lại từ đầu' }).click();
    await expect.poll(() => audio.evaluate((el) => el.paused)).toBe(false);
    await expect(status).toHaveText('Đang phát âm thanh minh họa.');
    const t1 = await audio.evaluate((el) => el.currentTime);
    await page.waitForTimeout(1200);
    const t2 = await audio.evaluate((el) => el.currentTime);
    expect(t2).toBeGreaterThan(t1);
    await shot(page, round, 'WEB-010', 'audio-playing');

    // 4. Đổi tốc độ bằng điều khiển hỗ trợ.
    await page.locator('select[aria-label="Tốc độ · Audio minh họa nhóm câu"]').selectOption('1.2');
    expect(await audio.evaluate((el) => el.playbackRate)).toBe(1.2);

    // 5. Dừng bằng phím Space (điều khiển gốc, có mô tả trong help).
    await audio.focus();
    await page.keyboard.press('Space');
    await expect.poll(() => audio.evaluate((el) => el.paused)).toBe(true);
    await expect(status).toContainText('Đã tạm dừng');

    // 6. Tiếp tục bằng Space lần nữa.
    await page.keyboard.press('Space');
    await expect.poll(() => audio.evaluate((el) => el.paused)).toBe(false);
    await expect(status).toHaveText('Đang phát âm thanh minh họa.');

    // 7. Sang câu khác → audio tự tạm dừng, không phát chồng.
    await page.getByRole('button', { name: 'Câu tiếp' }).click();
    await expect(page.locator('.player-section-bar')).toContainText('Câu 2 · vị trí 2/200');
    await expect.poll(() => audio.evaluate((el) => el.paused)).toBe(true);
    expect(await page.locator('audio').count()).toBe(1);

    // 8. Sang câu Reading (Part 5, câu 101) → không có audio/ảnh Listening.
    await page.locator('.player-map button[aria-label^="Câu 101"]').click();
    await expect(page.locator('.player-section-bar')).toContainText('Part 5');
    await expect(page.locator('audio')).toHaveCount(0);
    await expect(page.locator('figure.player-illustration')).toHaveCount(0);
    await shot(page, round, 'WEB-010', 'reading-no-media');

    // 9. Không có token phiên thật (demo).
    const dump = await storageDump(page);
    expect(dump.toLowerCase()).not.toContain('access_token');
    expect(dump.toLowerCase()).not.toContain('refresh_token');

    test.info().annotations.push({
      type: 'evidence',
      description: `round-${round}/WEB-010-*.png`,
    });
  });
}

