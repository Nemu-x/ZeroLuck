import { defineConfig, devices } from '@playwright/test';
import { ORIGIN, PORT, visitor } from './e2e/origin';

/** Runs against the production build: `pnpm build` first. */
export default defineConfig({
  testDir: 'e2e',
  testMatch: '*.e2e.ts',
  timeout: 90_000,
  workers: 3,
  fullyParallel: true,
  use: {
    baseURL: ORIGIN,
    trace: 'retain-on-failure',
    // A worker would answer from its cache what these tests replace or watch. pwa.e2e.ts allows it.
    serviceWorkers: 'block',
    // Pressing named points needs the flat board. board3d.e2e.ts covers the other one.
    storageState: visitor({ board: 'flat' }),
  },
  projects: [
    { name: 'chromium', use: devices['Desktop Chrome'] },
    // Playwright can only control service workers in Chromium, which pwa.e2e.ts is all about.
    { name: 'firefox', use: devices['Desktop Firefox'], testIgnore: 'pwa.e2e.ts' },
    { name: 'webkit', use: devices['Desktop Safari'], testIgnore: 'pwa.e2e.ts' },
  ],
  webServer: {
    command: `pnpm preview --port ${PORT} --strictPort`,
    url: ORIGIN,
    reuseExistingServer: false,
  },
});
