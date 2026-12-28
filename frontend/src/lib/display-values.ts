/** The tabs of a release, in order. */
export const CONTENT_TABS = ["notes", "changes", "readme"] as const
export type ContentTab = (typeof CONTENT_TABS)[number]

/** How the app looks on this device. */
export interface DisplaySettings {
  /** Show repositories' star counts. */
  stars: boolean
  /** Smaller list rows, so more fit on the screen. */
  compactList: boolean
  /** "3h ago", or the date. */
  dates: "relative" | "absolute"
  /** The tab a release opens on; "What's new" falls back to the notes where there is none. */
  openOn: ContentTab
}

export const DEFAULT_DISPLAY_SETTINGS: DisplaySettings = {
  stars: true,
  compactList: false,
  dates: "relative",
  openOn: "notes",
}

function readObject(stored: string | null): Record<string, unknown> {
  let value: unknown
  try {
    value = stored === null ? null : JSON.parse(stored)
  } catch {
    value = null
  }
  return value !== null && typeof value === "object" ? (value as Record<string, unknown>) : {}
}

/** Missing or invalid settings get their default. */
export function parseDisplaySettings(stored: string | null): DisplaySettings {
  const saved = readObject(stored)
  const defaults = DEFAULT_DISPLAY_SETTINGS
  return {
    stars: typeof saved.stars === "boolean" ? saved.stars : defaults.stars,
    compactList: typeof saved.compactList === "boolean" ? saved.compactList : defaults.compactList,
    dates: saved.dates === "relative" || saved.dates === "absolute" ? saved.dates : defaults.dates,
    openOn: CONTENT_TABS.find((tab) => tab === saved.openOn) ?? defaults.openOn,
  }
}
