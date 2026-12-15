// @ts-check
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';

export const EVIDENCE_ROOT = 'docs/screenshots/web-retest';

/** Chụp ảnh bằng chứng: docs/screenshots/web-retest/round-<n>/<TC>-<step>.png */
export async function shot(page, round, tc, step) {
  const file = join(EVIDENCE_ROOT, `round-${round}`, `${tc}-${step}.png`);
  mkdirSync(dirname(file), { recursive: true });
  await page.screenshot({ path: file, fullPage: true });
  return file;
}

/** Xoá sạch cookie + storage để bắt đầu một round độc lập. */
export async function resetBrowser(page, context) {
  await context.clearCookies();
  await page.goto('/');
  await page.evaluate(() => {
    localStorage.clear();
    sessionStorage.clear();
  });
}

/** Dump toàn bộ storage + cookie để kiểm tra không lộ token. */
export async function storageDump(page) {
  return page.evaluate(() =>
    JSON.stringify({
      local: { ...localStorage },
      session: { ...sessionStorage },
      cookie: document.cookie,
      body: document.body.innerText.slice(0, 2000),
    }),
  );
}
