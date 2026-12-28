import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react"
import {
  AccessibilityInfo,
  Alert,
  Animated,
  AppState,
  Keyboard,
  Pressable,
  Text,
  View,
} from "react-native"
import { useQueryClient } from "@tanstack/react-query"
import {
  DeferredActionQueue,
  hiddenRepositories,
} from "../../frontend/src/features/releases/deferred-actions/queue"
import type { Api, View as Folder } from "./client"
import { useReduceMotion } from "./motion"
import { Notices, type Notice } from "./notices"
import { styles, useColors } from "./ui"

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

/** Overlays the bottom of its parent. Native modals cover the inbox and need their own. */
export function UndoBar() {
  const c = useColors()
  const reduced = useReduceMotion()
  const { notices } = useUndo()
  const notice = useSyncExternalStore(notices.subscribe, notices.getSnapshot)
  // The last notice stays rendered while the bar fades out.
  const [shown, setShown] = useState(notice)
  if (notice && notice !== shown) setShown(notice)
  const [progress] = useState(() => new Animated.Value(0))
  useEffect(() => {
    const animation = Animated.timing(progress, {
      toValue: notice ? 1 : 0,
      duration: 180,
      useNativeDriver: true,
    })
    animation.start(({ finished }) => {
      if (finished && !notice) setShown(undefined)
    })
    return () => animation.stop()
  }, [notice, progress])
  if (!shown) return null
  const translateY = progress.interpolate({ inputRange: [0, 1], outputRange: [16, 0] })
  return (
    <Animated.View
      pointerEvents={notice ? "auto" : "none"}
      style={[
        styles.row,
        {
          position: "absolute",
          left: 12,
          right: 12,
          bottom: 12,
          paddingLeft: 16,
          paddingRight: 4,
          paddingVertical: 6,
          borderRadius: 16,
          borderWidth: 1,
          borderColor: c.border,
          backgroundColor: c.card,
          boxShadow: "0 4px 16px #0000002e",
          opacity: progress,
        },
        !reduced && { transform: [{ translateY }] },
      ]}
    >
      <View style={{ flex: 1 }}>
        <Text numberOfLines={1} style={{ color: c.ink, fontSize: 15, fontWeight: "600" }}>
          {shown.message}
        </Text>
        <Text numberOfLines={1} style={[styles.caption, { color: c.muted }]}>
          {shown.detail}
        </Text>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Undo: ${shown.message}, ${shown.detail}`}
        onPress={() => {
          notices.hide(shown.id)
          shown.undo()
        }}
        style={({ pressed }) => ({
          minHeight: 44,
          justifyContent: "center",
          paddingHorizontal: 16,
          borderRadius: 12,
          backgroundColor: pressed ? c.tint : "transparent",
        })}
      >
        <Text style={{ color: c.accent, fontSize: 16, fontWeight: "600" }}>Undo</Text>
      </Pressable>
    </Animated.View>
  )
}
