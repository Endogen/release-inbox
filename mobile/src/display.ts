import type { ContentTab } from "../../frontend/src/lib/display-values"

export type Theme = "system" | "dark" | "light"

export function savedTheme(value: string | null): Theme {
  return value === "dark" || value === "light" ? value : "system"
}

export function openingTab(tab: ContentTab, combined: boolean) {
  if (tab === "readme") return "README"
  return tab === "changes" && combined ? "What’s new" : "Notes"
}
