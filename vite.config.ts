import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  root: 'web',
  plugins: [react()],
  server: { proxy: { '/api': 'http://localhost:8787' } },
  build: { outDir: '../dist', emptyOutDir: true },
  test: {
    root: '.',
    include: ['api/test/**/*.test.ts', 'web/test/**/*.test.tsx'],
    setupFiles: ['web/test/setup.ts'],
  },
});
