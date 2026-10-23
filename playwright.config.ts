import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: 'e2e',
  use: { baseURL: 'http://localhost:5173' },
  webServer: [
    { command: 'npm run dev', url: 'http://localhost:5173', reuseExistingServer: true },
    {
      command: 'mkdir -p test-results && PORT=8788 DB_PATH=test-results/e2e-share.db node server/index.mjs',
      url: 'http://localhost:8788/healthz',
      reuseExistingServer: true,
    },
  ],
})
