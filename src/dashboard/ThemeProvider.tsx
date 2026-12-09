import { useCallback, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { ThemeContext } from './theme-context'
import type { ThemePreference } from './types'

const themeKey = 'music-house-theme'

function getStoredPreference(): ThemePreference {
  const preference = localStorage.getItem(themeKey)
  return preference === 'light' || preference === 'dark' ? preference : 'system'
}

function ThemeProvider({ children }: { children: ReactNode }) {
  const [preference, setPreferenceState] = useState<ThemePreference>(getStoredPreference)

  useEffect(() => {
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)')
    const applyTheme = () => {
      document.documentElement.dataset.theme =
        preference === 'system' ? (mediaQuery.matches ? 'dark' : 'light') : preference
    }

    applyTheme()
    mediaQuery.addEventListener('change', applyTheme)
    return () => mediaQuery.removeEventListener('change', applyTheme)
  }, [preference])

  const setPreference = useCallback((nextPreference: ThemePreference) => {
    localStorage.setItem(themeKey, nextPreference)
    setPreferenceState(nextPreference)
  }, [])

  const value = useMemo(() => ({ preference, setPreference }), [preference, setPreference])
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
}

export default ThemeProvider
