import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  timeout: 30_000,
  fullyParallel: true,
  reporter: 'list',
  use: {
    baseURL: 'http://127.0.0.1:4000',
    trace: 'on-first-retry',
  },
  projects: [
    {
      name: 'desktop-chromium',
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'mobile-chromium',
      use: {
        ...devices['Pixel 7'],
        viewport: { width: 390, height: 844 },
      },
    },
  ],
  webServer: [
    {
      command: 'node dist/www/server/server.mjs',
      url: 'http://127.0.0.1:4000/',
      reuseExistingServer: !process.env['CI'],
      env: { PORT: '4000' },
      timeout: 60_000,
    },
    {
      command: 'node scripts/serve-spa.mjs admin 4001',
      url: 'http://127.0.0.1:4001/login',
      reuseExistingServer: !process.env['CI'],
      timeout: 30_000,
    },
    {
      command: 'node scripts/serve-spa.mjs owner 4002',
      url: 'http://127.0.0.1:4002/login',
      reuseExistingServer: !process.env['CI'],
      timeout: 30_000,
    },
    {
      command: 'node scripts/serve-spa.mjs ops 4003',
      url: 'http://127.0.0.1:4003/login',
      reuseExistingServer: !process.env['CI'],
      timeout: 30_000,
    },
  ],
});
