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
    ...devices['Desktop Chrome'],
    baseURL: ORIGIN,
    trace: 'retain-on-failure',
    // Pressing named points needs the flat board. board3d.e2e.ts covers the other one.
    storageState: visitor({ board: 'flat' }),
  },
  webServer: {
    command: `pnpm preview --port ${PORT} --strictPort`,
    url: ORIGIN,
    reuseExistingServer: false,
  },
});
