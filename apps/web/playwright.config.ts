import { defineConfig, devices } from '@playwright/test';
import { ORIGIN, PORT, visitor } from './e2e/origin';


/** Runs against the production build: `pnpm build` first. */
export default defineConfig({
  testDir: 'e2e',
  testMatch: '*.e2e.ts',
  timeout: 90_000,
  // The machines of the CI draw 3D boards without a graphics card.
  expect: { timeout: process.env['CI'] ? 20_000 : 5_000 },
  workers: 3,
  fullyParallel: true,
  use: {
    ...devices['Desktop Chrome'],
    baseURL: ORIGIN,
    trace: 'retain-on-failure',
    // A worker would answer from its cache what these tests replace or watch. pwa.e2e.ts allows it.
    serviceWorkers: 'block',
    // Pressing named points needs the flat board. board3d.e2e.ts covers the other one.
    storageState: visitor({ board: 'flat' }),
  },
  webServer: {
    command: `pnpm preview --port ${PORT} --strictPort`,
    url: ORIGIN,
    reuseExistingServer: false,
  },
});
