import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './e2e-live',
  timeout: 90_000,
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:4000',
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    actionTimeout: 15_000,
    navigationTimeout: 20_000,
  },
  projects: [
    {
      name: 'desktop-chromium',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1440, height: 900 },
      },
    },
    {
      name: 'mobile-chromium',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 390, height: 844 },
        hasTouch: true,
        isMobile: true,
      },
    },
  ],
  webServer: [
    {
      command: 'node dist/www/server/server.mjs',
      url: 'http://localhost:4000/',
      reuseExistingServer: false,
      env: { PORT: '4000' },
      timeout: 60_000,
    },
    {
      command: 'node scripts/serve-spa.mjs admin 4001',
      url: 'http://localhost:4001/login',
      reuseExistingServer: false,
      timeout: 60_000,
    },
    {
      command: 'node scripts/serve-spa.mjs owner 4002',
      url: 'http://localhost:4002/login',
      reuseExistingServer: false,
      timeout: 60_000,
    },
    {
      command: 'node scripts/serve-spa.mjs ops 4003',
      url: 'http://localhost:4003/login',
      reuseExistingServer: false,
      timeout: 60_000,
    },
  ],
});
