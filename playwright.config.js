// @ts-check
import { defineConfig, devices } from '@playwright/test';

/**
 * Web UI retest — demo mode (http://localhost:3006).
 * Chạy từng test case, mỗi case 3 round; evidence ghi vào docs/screenshots/web-retest/round-N/.
 */
export default defineConfig({
  testDir: './tests/web',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 90_000,
  expect: { timeout: 15_000 },

  reporter: [
    ['list'],
    ['json', { outputFile: process.env.PW_JSON || 'test-results/web-ui-results.json' }],
    ['html', { outputFolder: 'playwright-report/web-ui', open: 'never' }],
  ],

  use: {
    baseURL: 'http://localhost:3006',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'off',
    actionTimeout: 15_000,
    navigationTimeout: 45_000,
  },

  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
