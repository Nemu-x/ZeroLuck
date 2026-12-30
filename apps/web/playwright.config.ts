import { defineConfig, devices } from '@playwright/test';
import { ORIGIN, PORT, visitor } from './e2e/origin';

/** The machines of the CI have no graphics card. */
const firefoxUserPrefs = { 'webgl.force-enabled': true };

/** Runs against the production build: `pnpm build` first. */
export default defineConfig({
  testDir: 'e2e',
  testMatch: '*.e2e.ts',
  // Whole games in WebKit take a minute on a fast computer, and the machines of the CI are slow.
  timeout: process.env['CI'] ? 180_000 : 90_000,
  // The machines of the CI draw 3D boards without a graphics card.
  expect: { timeout: process.env['CI'] ? 20_000 : 5_000 },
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
    { name: 'firefox', testIgnore: 'pwa.e2e.ts', use: { ...devices['Desktop Firefox'], launchOptions: { firefoxUserPrefs } } },
    { name: 'webkit', use: devices['Desktop Safari'], testIgnore: 'pwa.e2e.ts' },
  ],
  webServer: {
    command: `pnpm preview --port ${PORT} --strictPort`,
    url: ORIGIN,
    reuseExistingServer: false,
  },
});
