import { useSyncExternalStore } from "react"

import { readStorage, writeStorage } from "@/lib/storage"

import { parseDisplaySettings, type DisplaySettings } from "./display-values"
export * from "./display-values"

const STORAGE_KEY = "ghr-display"
let current = parseDisplaySettings(readStorage(STORAGE_KEY))
const listeners = new Set<() => void>()

function notify(): void {
  listeners.forEach((listener) => listener())
}

/** Changes made in another tab. */
function onStorage(event: StorageEvent): void {
  if (event.key !== STORAGE_KEY) return
  current = parseDisplaySettings(event.newValue)
  notify()
}

function subscribe(listener: () => void): () => void {
  if (listeners.size === 0) window.addEventListener("storage", onStorage)
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
    if (listeners.size === 0) window.removeEventListener("storage", onStorage)
  }
}

export function useDisplaySettings(): DisplaySettings {
  return useSyncExternalStore(subscribe, () => current)
}

export function updateDisplaySettings(changes: Partial<DisplaySettings>): void {
  current = { ...current, ...changes }
  writeStorage(STORAGE_KEY, JSON.stringify(current))
  notify()
}
