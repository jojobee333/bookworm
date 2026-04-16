import React, { useEffect, useState } from 'react'
import { LibraryView } from './views/LibraryView.js'
import { ReaderView } from './views/ReaderView.js'
import { SettingsView } from './views/SettingsView.js'
import type { Book, Settings } from './types/bookworm.js'
import { THEME_CHANGE_EVENT, applyThemePreference } from './theme.js'

type View = 'library' | 'reader' | 'settings'

export function App(): React.JSX.Element {
  const [view, setView] = useState<View>('library')
  const [activeBook, setActiveBook] = useState<Book | null>(null)
  const [themePreference, setThemePreference] = useState<Settings['theme']>('system')

  useEffect(() => {
    let cancelled = false

    void window.bookworm.settings.get().then(result => {
      if (!cancelled && !('error' in result)) {
        setThemePreference(result.theme)
      }
    })

    const handleThemeChange = (event: Event) => {
      const customEvent = event as CustomEvent<Settings['theme']>
      setThemePreference(customEvent.detail)
    }

    window.addEventListener(THEME_CHANGE_EVENT, handleThemeChange as EventListener)

    return () => {
      cancelled = true
      window.removeEventListener(THEME_CHANGE_EVENT, handleThemeChange as EventListener)
    }
  }, [])

  useEffect(() => {
    applyThemePreference(themePreference)

    if (themePreference !== 'system') {
      return
    }

    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)')
    const handleSystemThemeChange = () => {
      applyThemePreference('system')
    }

    mediaQuery.addEventListener('change', handleSystemThemeChange)
    return () => {
      mediaQuery.removeEventListener('change', handleSystemThemeChange)
    }
  }, [themePreference])

  const openBook = (book: Book) => {
    setActiveBook(book)
    setView('reader')
  }

  return (
    <div className="app-shell">
      <nav className="app-nav">
        <div className="app-brand">
          <span className="app-brand-kicker">Private reading workspace</span>
          <span className="app-brand-title">Bookworm</span>
        </div>

        <div className="nav-actions">
          <button onClick={() => setView('library')} className={navButtonClass(view === 'library')}>Library</button>
          {activeBook && (
            <button onClick={() => setView('reader')} className={navButtonClass(view === 'reader')}>Reader</button>
          )}
          <button onClick={() => setView('settings')} className={navButtonClass(view === 'settings')}>Settings</button>
        </div>
      </nav>

      <main className="app-main">
        {view === 'library' && <LibraryView onOpenBook={openBook} />}
        {view === 'reader' && activeBook && <ReaderView book={activeBook} />}
        {view === 'settings' && <SettingsView />}
      </main>
    </div>
  )
}

function navButtonClass(active: boolean): string {
  return active ? 'nav-button nav-button--active' : 'nav-button'
}
