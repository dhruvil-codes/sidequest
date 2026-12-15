import os from 'node:os';
import path from 'node:path';
import { defineConfig } from '@playwright/test';

const PORT = Number(process.env.E2E_PORT || 3456);
const BASE_URL = process.env.E2E_BASE_URL || `http://127.0.0.1:${PORT}`;
const DB_PATH = path.join(os.tmpdir(), `sidequest-e2e-${PORT}.sqlite`);

export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  expect: {
    timeout: 10_000,
  },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: BASE_URL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    launchOptions: {
      executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome',
      args: ['--no-sandbox', '--disable-setuid-sandbox'],
    },
  },
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : {
        command: `rm -f "${DB_PATH}" "${DB_PATH}-shm" "${DB_PATH}-wal" && node dist/server/server/index.js`,
        url: `${BASE_URL}/api/health`,
        reuseExistingServer: false,
        timeout: 30_000,
        env: {
          ...process.env,
          NODE_ENV: 'production',
          DEMO_MODE: 'true',
          PORT: String(PORT),
          APP_ORIGIN: BASE_URL,
          DATABASE_PATH: DB_PATH,
        },
      },
});
