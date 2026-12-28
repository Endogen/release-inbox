import { createContext, useContext, useState, type ReactNode } from "react"
import { Alert, useColorScheme } from "react-native"
import * as SecureStore from "expo-secure-store"
import { parseDisplaySettings, type DisplaySettings } from "../../frontend/src/lib/display-values"
import { savedTheme, type Theme } from "./display"

const settingsKey = "releases.display"
const themeKey = "releases.theme"
type Options = DisplaySettings & { theme: Theme }

function load(key: string) {
  try {
    return SecureStore.getItem(key)
  } catch {
    return null
  }
}

const DisplayContext = createContext<{
  settings: Options
  update: (change: Partial<Options>) => void
} | null>(null)

export function DisplayProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<Options>(() => ({
    ...parseDisplaySettings(load(settingsKey)),
    theme: savedTheme(load(themeKey)),
  }))
  function update(change: Partial<Options>) {
    const next = { ...settings, ...change }
    try {
      const { theme, ...display } = next
      if (change.theme) SecureStore.setItem(themeKey, theme)
      else SecureStore.setItem(settingsKey, JSON.stringify(display))
      setSettings(next)
    } catch {
      Alert.alert("Couldn’t save display settings")
    }
  }
  return <DisplayContext.Provider value={{ settings, update }}>{children}</DisplayContext.Provider>
}

export function useDisplay() {
  const ctx = useContext(DisplayContext)
  if (!ctx) throw new Error("Missing DisplayProvider")
  return ctx
}

export function useDarkMode() {
  const system = useColorScheme()
  const {
    settings: { theme },
  } = useDisplay()
  return (theme === "system" ? system : theme) === "dark"
}
