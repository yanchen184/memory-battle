import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: 'tests/e2e',
  outputDir: 'dist/test-results',
  timeout: 180_000,
  workers: 1,
  reporter: 'list',
  use: { viewport: { width: 1280, height: 900 }, screenshot: 'only-on-failure' },
  webServer: [
    { command: 'node server/index.js', port: 3102, env: { PORT: '3102' } },
    { command: 'npx vite --port 5291 --strictPort', port: 5291, env: { VITE_WS_URL: 'ws://localhost:3102' } },
    {
      command: 'node tests/e2e/build-deployed.mjs && npx vite preview dist/deployed --port 5292 --strictPort',
      port: 5292,
      timeout: 120_000,
    },
  ],
})
