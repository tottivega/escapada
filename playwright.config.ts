import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: 'e2e',
  testMatch: '*.e2e.ts',
  // Everybody draws a whole country without a graphics card, so one at a time.
  workers: 1,
  timeout: 180_000,
  expect: { timeout: 60_000 },
  forbidOnly: Boolean(process.env.CI),
  reporter: 'list',
  use: {
    baseURL: 'http://localhost:4173',
    locale: 'es-MX',
    // Drawing takes most of the time, so few pixels and no animations.
    viewport: { width: 900, height: 560 },
    contextOptions: { reducedMotion: 'reduce' },
    launchOptions: {
      args: ['--use-gl=angle', '--use-angle=swiftshader', '--ignore-gpu-blocklist'],
    },
  },
  webServer: { command: 'npm run preview', port: 4173, reuseExistingServer: !process.env.CI },
})
