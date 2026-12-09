import { defineConfig } from '@playwright/test';

const PORT = Number(process.env.STUDIO_PORT ?? 4400);

export default defineConfig({
  testDir: './tests',
  timeout: 90_000,
  workers: 1, // the test edits a real content file
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    // Uses the installed Google Chrome; Playwright's bundled browsers don't support every OS.
    channel: process.env.PW_CHANNEL ?? 'chrome',
    trace: 'retain-on-failure',
  },
  webServer: {
    // --ignore-lock keeps `astro dev` in the foreground (Astro 7 auto-backgrounds
    // when it detects a coding agent, which would make Playwright think it exited).
    command: `npx astro dev --port ${PORT} --ignore-lock`,
    url: `http://127.0.0.1:${PORT}/`,
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
