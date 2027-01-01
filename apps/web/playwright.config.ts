import { defineConfig, devices } from '@playwright/test';

// Own ports and database, so a running `npm run dev` and its data are never touched.
const API_PORT = 8788;
const WEB_PORT = 5174;

export default defineConfig({
  testDir: './e2e',
  forbidOnly: !!process.env.CI,
  reporter: 'list',
  // Tests share one database.
  workers: 1,
  use: { baseURL: `http://localhost:${WEB_PORT}`, trace: 'retain-on-failure' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      name: 'api',
      cwd: '../api',
      command: 'rm -f e2e.db e2e.db-wal e2e.db-shm && npm run db:migrate && npm run db:seed && npm run start',
      env: { DATABASE_PATH: './e2e.db', PORT: String(API_PORT), AUTH_MODE: 'dev' },
      url: `http://localhost:${API_PORT}/api/auth/config`,
      reuseExistingServer: false,
    },
    {
      name: 'web',
      command: `npm run dev -- --port ${WEB_PORT} --strictPort`,
      env: { API_URL: `http://localhost:${API_PORT}` },
      url: `http://localhost:${WEB_PORT}`,
      reuseExistingServer: false,
    },
  ],
});
