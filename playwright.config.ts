import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  timeout: 45_000,
  use: {
    baseURL: 'http://localhost:4173',
    channel: 'chrome',
    headless: true,
    acceptDownloads: true,
    viewport: { width: 1280, height: 860 },
    launchOptions: {
      args: ['--no-proxy-server'],
    },
  },
  webServer: {
    command: 'npm run preview -- --host localhost --port 4173 --strictPort',
    url: 'http://localhost:4173',
    reuseExistingServer: !process.env.CI,
    timeout: 30_000,
  },
});
