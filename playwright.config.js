import { defineConfig, devices } from '@playwright/test';
import dotenv from 'dotenv';

dotenv.config();

export default defineConfig({
  testDir: './tests',
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: 1,
  reporter: [['html', { open: 'never' }], ['list']],
  timeout: Number(process.env.PLAYWRIGHT_TEST_TIMEOUT || 30000),
  use: {
    baseURL: process.env.BEECEPTOR_APP_BASE_URL,
    storageState: process.env.AUTH_STORAGE_STATE || 'playwright/.auth/user.json',
    actionTimeout: Number(process.env.PLAYWRIGHT_ACTION_TIMEOUT || 10000),
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], channel: 'chrome' },
    },
  ],
});

