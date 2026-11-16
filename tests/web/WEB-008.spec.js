// @ts-check
/**
 * WEB-008 — Danh sách và chi tiết Full Test.
 * Môi trường: DEMO (fixture: full-test-01 "TOEIC toàn diện 01", FULL_TEST, 7200s).
 * Mỗi round là một context sạch, có evidence riêng.
 */
import { test, expect } from '@playwright/test';
import { shot, resetBrowser, storageDump } from './helpers.js';

const ROUNDS = [1, 2, 3];
const TITLE = 'TOEIC toàn diện 01';

for (const round of ROUNDS) {
  test(`WEB-008 — Round ${round} — Danh sách và chi tiết Full Test`, async ({ page, context }) => {
    if (round > 1) await resetBrowser(page, context);

    // 1. Mở danh sách đề thi.
    await page.goto('/exam');
    await expect(page.getByRole('heading', { name: 'Thư viện đề thi' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Khám phá đề thi' })).toBeVisible();
    await shot(page, round, 'WEB-008', 'list-all');

    // 2. Lọc loại đề = Full Test → chỉ còn đề Full Test, không trộn Mini Test.
    await page.locator('#exam-type').selectOption('FULL_TEST');
    await expect(page.getByRole('status').filter({ hasText: '2 / 4 đề' })).toBeVisible();
    const cards = page.locator('.exam-card');
    await expect(cards).toHaveCount(2);
    await expect(page.locator('.exam-card').getByText('Mini Test', { exact: true })).toHaveCount(0);
    await expect(page.locator('.exam-card').getByText('Full Test', { exact: true })).toHaveCount(2);
    await shot(page, round, 'WEB-008', 'list-filtered-full');

    // 3. Thẻ đề Full Test đúng số câu / thời lượng / Part.
    const card = cards.filter({ hasText: TITLE });
    await expect(card).toHaveCount(1);
    const metrics = card.locator('.exam-card-metrics');
    await expect(metrics).toContainText('200 câu');
    await expect(metrics).toContainText('120 phút');
    await expect(metrics).toContainText('7 Part');
    const tags = card.locator('.exam-part-tags span');
    await expect(tags).toHaveCount(7);
    await expect(tags.nth(0)).toHaveText('Part 1');
    await expect(tags.nth(6)).toHaveText('Part 7');

    // 4. Mở chi tiết đề Full Test.
    await card.getByRole('link', { name: `Xem chi tiết: ${TITLE}` }).click();
    await expect(page).toHaveURL(/\/exam\/full-test-01/);
    await expect(page.getByRole('heading', { name: TITLE, level: 1 })).toBeVisible();

    // 5. Chi tiết đúng tên / loại / thời lượng / cấu trúc 200 câu.
    const meta = page.locator('.exam-detail-meta');
    await expect(meta.getByText('Full Test', { exact: true })).toBeVisible();
    await expect(meta).toContainText('200 câu');
    await expect(meta).toContainText('7 Part');
    await expect(meta).toContainText('120 phút khi làm toàn đề');

    // 6. Không trộn Mini Test / Part lẻ trên trang chi tiết Full Test.
    await expect(page.getByText('Mini Test', { exact: true })).toHaveCount(0);
    const partRows = page.locator('.exam-part-row');
    await expect(partRows).toHaveCount(7);
    for (let part = 1; part <= 7; part += 1) {
      await expect(partRows.nth(part - 1)).toContainText(`Part ${part} ·`);
    }
    const sum = await partRows.locator('.exam-part-count').evaluateAll((nodes) =>
      nodes.reduce((total, node) => total + (parseInt(node.textContent ?? '0', 10) || 0), 0),
    );
    expect(sum).toBe(200);

    // 7. Bước hiện tại là bước 2 (Chọn chế độ & Part).
    await expect(page.locator('[aria-current="step"]')).toContainText('Chọn chế độ & Part');
    await shot(page, round, 'WEB-008', 'detail-full-test');

    // 8. Không có token phiên thật (demo).
    const dump = await storageDump(page);
    expect(dump.toLowerCase()).not.toContain('access_token');
    expect(dump.toLowerCase()).not.toContain('refresh_token');

    test.info().annotations.push({
      type: 'evidence',
      description: `round-${round}/WEB-008-*.png`,
    });
  });
}
