import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  testMatch: '**/*.spec.js',
  timeout: 90_000,
  reporter: process.env.CI ? [['list'], ['github']] : 'list',
  workers: 1,
  use: {
    ...devices['iPhone 13'],
    browserName: 'chromium',
    actionTimeout: 10000,
    navigationTimeout: 15000,
    trace: 'retain-on-failure',
    launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE },
    baseURL: 'http://localhost:4173',
  },
  webServer: [
    { command: 'npm run dev -- --port 4173 --strictPort --bypass-lock', env: { VITE_USE_EMULATORS: 'true', VITE_PADDLE_OCR_ENABLED: 'true' }, url: 'http://localhost:4173' },
    { command: 'npm run preview -- --port 4174 --strictPort --bypass-lock', url: 'http://localhost:4174' },
  ],
});
