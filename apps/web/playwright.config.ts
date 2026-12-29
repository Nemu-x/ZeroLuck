import { defineConfig, devices } from '@playwright/test';

const url = 'http://localhost:4917';

/** Runs against the production build: `pnpm build` first. */
export default defineConfig({
  testDir: 'e2e',
  testMatch: '*.e2e.ts',
  timeout: 90_000,
  workers: 3,
  fullyParallel: true,
  use: { ...devices['Desktop Chrome'], baseURL: url, trace: 'retain-on-failure' },
  webServer: { command: 'pnpm preview --port 4917 --strictPort', url, reuseExistingServer: false },
});
