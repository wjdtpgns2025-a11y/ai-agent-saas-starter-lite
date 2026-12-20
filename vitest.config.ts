import { defineConfig } from 'vitest/config';
import path from 'node:path';

export default defineConfig({
  // Bind explicitly to IPv4 loopback so the Vite server never has to resolve
  // the hostname "localhost" (some minimal containers cannot resolve it).
  server: { host: '127.0.0.1', port: 0 },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    testTimeout: 15_000,
  },
});
