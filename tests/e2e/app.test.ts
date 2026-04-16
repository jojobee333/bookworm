import { test, expect, _electron as electron } from '@playwright/test'
import path from 'path'

// TC-038: Library view renders without crashing
// TC-039: Clicking Settings nav shows the Settings view
// TC-040: Clicking Library nav shows the Library view
// TC-041: window.bookworm API surface is exposed to renderer

const APP_PATH = path.resolve(__dirname, '../../')

// These tests require: `pnpm build` before running (built app must exist)
// Run with: pnpm test:e2e

test('TC-038: app launches and Library view is shown by default', async () => {
  const app = await electron.launch({ args: [APP_PATH] })
  const window = await app.firstWindow()
  await window.waitForLoadState()

  const heading = await window.locator('h1').first().textContent()
  expect(heading).toContain('My Library')

  await app.close()
})

test('TC-039: Settings nav shows settings heading', async () => {
  const app = await electron.launch({ args: [APP_PATH] })
  const window = await app.firstWindow()
  await window.waitForLoadState()

  await window.click('button:has-text("Settings")')
  const heading = await window.locator('h1').first().textContent()
  expect(heading).toContain('Settings')

  await app.close()
})

test('TC-040: Library nav returns to library', async () => {
  const app = await electron.launch({ args: [APP_PATH] })
  const window = await app.firstWindow()
  await window.waitForLoadState()

  await window.click('button:has-text("Settings")')
  await window.click('button:has-text("Library")')
  const heading = await window.locator('h1').first().textContent()
  expect(heading).toContain('My Library')

  await app.close()
})

test('TC-041: window.bookworm API is exposed', async () => {
  const app = await electron.launch({ args: [APP_PATH] })
  const appWindow = await app.firstWindow()
  await appWindow.waitForLoadState()

  const hasApi = await appWindow.evaluate(() => typeof window.bookworm === 'object')
  expect(hasApi).toBe(true)

  await app.close()
})
