import { defineConfig, devices } from '@playwright/test';

const url = 'http://localhost:4917';
// Pressing named points needs the flat board. board3d.e2e.ts covers the other one.
const settings = { name: 'zeroluck.settings', value: JSON.stringify({ board: 'flat' }) };

/** Runs against the production build: `pnpm build` first. */
export default defineConfig({
  testDir: 'e2e',
  testMatch: '*.e2e.ts',
  timeout: 90_000,
  workers: 3,
  fullyParallel: true,
  use: { ...devices['Desktop Chrome'], baseURL: url, trace: 'retain-on-failure', storageState: { cookies: [], origins: [{ origin: url, localStorage: [settings] }] } },
  webServer: { command: 'pnpm preview --port 4917 --strictPort', url, reuseExistingServer: false },
});
