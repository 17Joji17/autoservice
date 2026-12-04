import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  timeout: 60000,
  expect: { timeout: 10000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  globalTeardown: './support/teardown.ts',
  reporter: [['list'], ['html', { open: 'never' }], ['./support/plan-reporter.ts']],
  use: {
    baseURL: 'http://127.0.0.1:5180',
    actionTimeout: 10000,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'api',
      testMatch: '**/api/*.spec.ts',
      use: { baseURL: 'http://127.0.0.1:18080/api/v1/' },
    },
    { name: 'chromium', testMatch: '**/ui/*.spec.ts', use: { ...devices['Desktop Chrome'] } },
    { name: 'firefox', testMatch: '**/ui/*.spec.ts', use: { ...devices['Desktop Firefox'] } },
    {
      name: 'mobile-chromium',
      testMatch: '**/ui/*.spec.ts',
      use: { ...devices['Desktop Chrome'], viewport: { width: 360, height: 800 } },
    },
    {
      name: 'mobile-firefox',
      testMatch: '**/ui/*.spec.ts',
      use: { ...devices['Desktop Firefox'], viewport: { width: 360, height: 800 } },
    },
  ],
  webServer: [
    {
      command: 'go test -count=1 -run ^TestBrowserServer$ -timeout 2h ./internal/api',
      cwd: '../backend',
      url: 'http://127.0.0.1:18080/health',
      reuseExistingServer: false,
      timeout: 120000,
      env: {
        AUTOSERVICE_BROWSER_ADDR: '127.0.0.1:18080',
        AUTOSERVICE_TEST_DATABASE_URL:
          process.env.AUTOSERVICE_TEST_DATABASE_URL ??
          'postgres://autoservice:autoservice@127.0.0.1:5432/autoservice?sslmode=disable',
        GIN_MODE: 'release',
      },
    },
    {
      command: 'npm run dev -- --host 127.0.0.1 --port 5180 --strictPort',
      cwd: '../frontend',
      url: 'http://127.0.0.1:5180',
      reuseExistingServer: false,
      env: { VITE_API_BASE_URL: 'http://127.0.0.1:18080/api/v1' },
    },
  ],
});
