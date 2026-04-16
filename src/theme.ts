import type { Settings } from './types/bookworm.js'

export const THEME_CHANGE_EVENT = 'bookworm:theme-change'

export function applyThemePreference(theme: Settings['theme']): 'light' | 'dark' {
  const resolvedTheme = resolveThemePreference(theme)

  document.documentElement.dataset.theme = resolvedTheme
  document.documentElement.style.colorScheme = resolvedTheme

  return resolvedTheme
}

export function dispatchThemePreference(theme: Settings['theme']): void {
  window.dispatchEvent(new CustomEvent<Settings['theme']>(THEME_CHANGE_EVENT, { detail: theme }))
}

export function resolveThemePreference(theme: Settings['theme']): 'light' | 'dark' {
  if (theme === 'system') {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
  }

  return theme
}