import { defineConfig } from '@playwright/test'
import path from 'path'

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 60_000,
  use: {
    // Electron app is launched in the tests themselves via _electron API
  },
  projects: [
    {
      name: 'electron',
      use: {}
    }
  ]
})
