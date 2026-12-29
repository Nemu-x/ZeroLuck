import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// A relative base serves both the project Pages URL and the custom domain.
export default defineConfig({
  base: './',
  plugins: [react()],
  worker: { format: 'es' },
});
