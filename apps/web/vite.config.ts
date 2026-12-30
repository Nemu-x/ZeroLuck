import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { site } from './build/site.ts';

// To switch offline mode off for everyone, set this to false and deploy. See docs/deployment.md.
const OFFLINE = true;

// A relative base serves both the project Pages URL and the custom domain.
export default defineConfig({
  base: './',
  plugins: [react(), site({ offline: OFFLINE && process.env['OFFLINE'] !== 'off' })],
  worker: { format: 'es' },
});
