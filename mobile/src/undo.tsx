import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react"
import { AccessibilityInfo, Alert, AppState, Keyboard } from "react-native"
import { useQueryClient } from "@tanstack/react-query"
import {
  DeferredActionQueue,
  hiddenRepositories,
} from "../../frontend/src/features/releases/deferred-actions/queue"
import { ActionBar } from "./ActionBar"
import type { Api, View as Folder } from "./client"
import { Notices, type Notice } from "./notices"

const UNDO_MS = 6000

interface Undo {
  /** Holds actions back until they can no longer be undone. */
  queue: DeferredActionQueue
  notices: Notices
  /** Offers to reverse an action the server has already applied. */
  offer: (notice: Omit<Notice, "undo">, reverse: () => Promise<unknown>) => void
}

const UndoContext = createContext<Undo | null>(null)

export function UndoProvider({ api, children }: { api: Api; children: ReactNode }) {
  const cache = useQueryClient()
  const [undo] = useState<Undo>(() => {
    const refresh = () => cache.invalidateQueries({ queryKey: ["releases"] })
    const notices = new Notices()
    function show(notice: Notice, lifetime?: number) {
      // It would cover the bar, for example after searching.
      Keyboard.dismiss()
      notices.show(notice, lifetime)
      AccessibilityInfo.announceForAccessibility(`${notice.message}, ${notice.detail}`)
    }
    const queue = new DeferredActionQueue(
      {
        commit: async ({ id, path, body }) => {
          notices.hide(id)
          await api.post(path, body)
          await refresh()
        },
        onScheduled: ({ id, message, description = "" }, queue) =>
          show({ id, message, detail: description, undo: () => queue.undo(id) }),
        onSettled: ({ id }) => notices.hide(id),
        onError: ({ errorMessage }, error) => fail(errorMessage, error),
      },
      UNDO_MS
    )
    return {
      queue,
      notices,
      offer: (notice, reverse) => {
        const run = () => reverse().then(refresh, (error) => fail("Couldn’t undo", error))
        show({ ...notice, undo: () => void run() }, UNDO_MS)
      },
    }
  })
  useEffect(() => {
    // Timers stop in the background, and the system may end the app there.
    const listener = AppState.addEventListener("change", (state) => {
      if (state === "background") void undo.queue.flush()
    })
    return () => listener.remove()
  }, [undo])
  return <UndoContext value={undo}>{children}</UndoContext>
}

function fail(title: string, error: unknown) {
  Alert.alert(title, error instanceof Error ? error.message : undefined)
}

export function useUndo() {
  const undo = useContext(UndoContext)
  if (!undo) throw new Error("Missing UndoProvider")
  return undo
}

/** Repositories whose entry an action waiting for undo has taken out of a folder. */
export function usePendingRepositories(view: Folder) {
  const { queue } = useUndo()
  const pending = useSyncExternalStore(queue.subscribe, queue.getSnapshot)
  return useMemo(() => hiddenRepositories(pending, view), [pending, view])
}

export function useUndoNotice() {
  const { notices } = useUndo()
  return useSyncExternalStore(notices.subscribe, notices.getSnapshot)
}

/** Overlays the bottom of its parent. Native modals cover the inbox and need their own. */
export function UndoBar() {
  const { notices } = useUndo()
  return (
    <ActionBar
      notice={useUndoNotice()}
      action="Undo"
      onAction={({ id, undo }) => {
        notices.hide(id)
        undo()
      }}
    />
  )
}
