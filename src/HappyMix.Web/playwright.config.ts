import { defineConfig, devices } from '@playwright/test';

/**
 * Runs against the bot in Preview mode, with sample data and no Discord (tools/preview.ps1). They start
 * one of their own with fresh data, on another port and with another database than the preview you look at. Build the
 * bot and this site first. To run desktop and phone at the same time, give one of them another port in HAPPYMIX_URL.
 */
// On a developer's computer the installed Chrome does; CI downloads Playwright's own.
const channel = process.env.CI ? undefined : 'chrome';
const url = process.env.HAPPYMIX_URL ?? 'http://localhost:5290';
const { port } = new URL(url);

export default defineConfig({
  testDir: 'e2e',
  globalSetup: './e2e/ready.ts',
  // The tests change the same sample data.
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: { baseURL: url, trace: 'retain-on-failure', locale: 'en-GB' },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], channel, viewport: { width: 1440, height: 1000 } } },
    { name: 'phone', use: { ...devices['Pixel 7'], channel }, dependencies: ['desktop'] },
  ],
  webServer: {
    command: `pwsh -NoProfile -File ../../tools/preview.ps1 -NoBuild -Reset -Port ${port} -Database e2e-${port}`,
    url: `${url}/preview`,
    reuseExistingServer: !process.env.CI,
    timeout: 90_000,
  },
});
