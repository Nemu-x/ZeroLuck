import { defineConfig } from '@playwright/test';
import base from './playwright.config';

/**
 * One game over real WebRTC and public relays: `pnpm --filter @zeroluck/web e2e:webrtc`.
 * It depends on servers of other people, so CI does not run it.
 */
export default defineConfig({
  ...base,
  testMatch: '*.webrtc.ts',
  workers: 1,
  retries: 0,
  use: { ...base.use, serviceWorkers: 'allow' },
});
