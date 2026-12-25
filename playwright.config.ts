import { defineConfig, devices } from '@playwright/test'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const port = '4286'
const baseURL = 'http://127.0.0.1:' + port
export default defineConfig({
  testDir: './tests',
  testMatch: '**/*.spec.ts',
  timeout: 55_000,
  expect: { timeout: 12000 },
  workers: 2,
  retries: 0,
  outputDir: join(tmpdir(), 'zhiyin-playwright'),
  use: { baseURL, locale: 'zh-CN', reducedMotion: 'reduce', serviceWorkers: 'block' },
  reporter: 'list',
  webServer: {
    command: 'node scripts/serve.mjs', env: { ZHIYIN_PORT: port, ZHIYIN_TEST: 'true' },
    url: baseURL, reuseExistingServer: false, timeout: 30000,
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } },
    { name: 'mobile', use: { ...devices['Pixel 7'], viewport: { width: 390, height: 844 } } },
    { name: 'webkit', use: { ...devices['iPhone 14'], launchOptions: { executablePath: process.env.WEBKIT_PATH || undefined } } },
  ],
})
