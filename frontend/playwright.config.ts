import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  timeout: 60000,
  fullyParallel: false,
  workers: 1,
  globalTeardown: './e2e/teardown.ts',
  use: { actionTimeout: 10000, baseURL: 'http://127.0.0.1:5180', trace: 'retain-on-failure' },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
    {
      name: 'mobile-chromium',
      use: { ...devices['Desktop Chrome'], viewport: { width: 360, height: 800 } },
    },
    {
      name: 'mobile-firefox',
      use: { ...devices['Desktop Firefox'], viewport: { width: 360, height: 800 } },
    },
  ],
  webServer: [
    {
      command: 'go test -count=1 -run ^TestBrowserServer$ -timeout 20m ./internal/api',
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
      url: 'http://127.0.0.1:5180',
      reuseExistingServer: false,
      env: { VITE_API_BASE_URL: 'http://127.0.0.1:18080/api/v1' },
    },
  ],
});
