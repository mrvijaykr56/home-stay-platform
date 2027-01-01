import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  timeout: 30_000,
  fullyParallel: true,
  reporter: 'list',
  use: {
    baseURL: 'http://localhost:4200',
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
  webServer: {
    command: 'node dist/homestay/server/server.mjs',
    url: 'http://localhost:4200/',
    reuseExistingServer: !process.env['CI'],
    env: { PORT: '4200', API_UPSTREAM_URL: 'http://127.0.0.1:59999' },
    timeout: 60_000,
  },
});
