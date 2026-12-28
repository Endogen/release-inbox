import { useEffect, useRef } from "react"

import type { Release } from "@/lib/api/types"

interface Options {
  enabled: boolean
  /** The current list entry, which can change while the detail stays open. */
  entry?: Release
  /** Called with the entry the user viewed when moving on from its repository. */
  onMoveOn: (release: Release) => void
}

/**
 * Notices when the user moves on from a repository: selects another one or closes the release.
 * Returns ``skip``: call it when an action moves the selection off the release (snoozing it,
 * for example), which isn't moving on from it.
 */
export function useMoveOnFromRepository(
  selected: Release | undefined,
  { enabled, entry, onMoveOn }: Options
) {
  const shown = useRef<Release | undefined>(undefined)
  const skipped = useRef(false)

  // Runs after every render, so ``shown`` has the release's latest state.
  useEffect(() => {
    const left = shown.current
    // Keep a viewed entry while browsing its older versions. A new list entry
    // only becomes the target once its own detail has been shown.
    if (left && left.repository.id === selected?.repository.id) {
      shown.current = entry?.id === left.id ? entry : selected
      return
    }
    shown.current = selected
    if (!left) return
    if (skipped.current) {
      skipped.current = false
      return
    }
    if (enabled) onMoveOn(left)
  })

  return function skip() {
    skipped.current = shown.current !== undefined
  }
}
