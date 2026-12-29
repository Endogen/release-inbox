import { useCallback, useEffect, useState, useSyncExternalStore } from "react"
import { Alert, AppState, Linking, PermissionsAndroid, Text, View } from "react-native"
import { useMutation, useQueryClient, type InfiniteData } from "@tanstack/react-query"
import { BellRing, Settings2 } from "lucide-react-native"
import { formatAge } from "../../frontend/src/lib/time"
import * as background from "./background"
import type { Api, ReleaseListItem, ReleasePage, Scope } from "./client"
import { Detail } from "./Detail"
import { Toggle } from "./DisplaySettings"
import { Button, Failure, Group, styles, useColors } from "./ui"

const inbox: Scope = { view: "inbox", search: "" }

/** Keeps note of what the user has seen, so that the checks don't tell it again. */
export function useAlertMemory(
  api: Api,
  { view, search }: Scope,
  data: InfiniteData<ReleasePage> | undefined
) {
  // Also when it is turned on, in case the first check fails.
  const { enabled } = useSyncExternalStore(background.subscribe, background.alertSettings)
  useEffect(() => {
    if (!enabled || !data || view !== "inbox" || search) return
    const items = data.pages.flatMap((page) => page.items)
    const whole = items.length >= (data.pages.at(-1)?.total ?? 0)
    void background.rememberInbox(items, whole).catch(() => {})
  }, [data, enabled, search, view])
  useEffect(() => {
    const listener = AppState.addEventListener("change", (state) => {
      if (state === "background") void background.rememberSnoozes(api).catch(() => {})
    })
    return () => listener.remove()
  }, [api])
}

function ago(date: string) {
  const age = formatAge(date, Date.now())
  return age === "now" ? "just now" : `${age} ago`
}

/** The release as an entry of the inbox, with the older unread releases it stands for. */
async function entryOf(api: Api, id: number): Promise<ReleaseListItem> {
  const release = await api.detail(id)
  const unread = await api.unread(release.repository.id, "")
  // A newer release, such as a pre-release without alerts, can come before it.
  const position = unread.findIndex((item) => item.id === id)
  return { ...release, older_count: position < 0 ? 0 : unread.length - position - 1 }
}

/** Shows what an opened notification is about. */
export function OpenedRelease({ api, showInbox }: { api: Api; showInbox: () => void }) {
  const cache = useQueryClient()
  const [entry, setEntry] = useState<ReleaseListItem>()
  const open = useCallback(
    (id: number | null) => {
      // The list may be older than the notification.
      void cache.invalidateQueries({ queryKey: ["releases"] })
      if (id === null) {
        setEntry(undefined)
        showInbox()
        return
      }
      entryOf(api, id).then(setEntry, (error: Error) =>
        Alert.alert("Couldn’t open the release", error.message)
      )
    },
    [api, cache, showInbox]
  )
  useEffect(() => {
    void background.resume().catch(() => {})
    return background.onOpened(open)
  }, [open])
  if (!entry) return null
  const close = () => setEntry(undefined)
  return <Detail key={entry.id} api={api} entry={entry} scope={inbox} close={close} />
}

/** Whether Android lets the app show notifications, which the user can change meanwhile. */
function useAllowed() {
  const [allowed, setAllowed] = useState(background.allowed)
  useEffect(() => {
    const listener = AppState.addEventListener("change", () => setAllowed(background.allowed()))
    return () => listener.remove()
  }, [])
  return [allowed, setAllowed] as const
}

export function AlertSettingsGroup() {
  return background.supported ? <Form /> : null
}

function Form() {
  const c = useColors()
  const settings = useSyncExternalStore(background.subscribe, background.alertSettings)
  const [allowed, setAllowed] = useAllowed()
  const change = useMutation({
    mutationFn: async (enabled: boolean) => {
      if (enabled) {
        // Android 12 and older allow it without asking.
        await PermissionsAndroid.request("android.permission.POST_NOTIFICATIONS")
        setAllowed(background.allowed())
        if (!background.allowed()) {
          Alert.alert(
            "Notifications are blocked",
            "Allow notifications for Releases in Android’s settings, then turn this on.",
            [
              { text: "Not now", style: "cancel" },
              { text: "Open settings", onPress: () => void Linking.openSettings() },
            ]
          )
          return
        }
      }
      await background.setAlerts(enabled)
    },
    onError: (error) => Alert.alert("Couldn’t change notifications", error.message),
  })
  const { enabled, checkedAt, error } = settings
  return (
    <>
      <Text style={[styles.label, { color: c.muted }]}>This phone</Text>
      <Group>
        <Toggle
          title="Notify on this phone"
          description="Checks your server when Android allows it, usually every 15 to 45 minutes"
          value={enabled}
          disabled={change.isPending}
          change={change.mutate}
        />
        {enabled && (
          <View style={{ paddingHorizontal: 16, paddingBottom: 16, gap: 12 }}>
            {allowed ? (
              <>
                <Text style={[styles.caption, { color: c.muted }]}>
                  {checkedAt ? `Last checked ${ago(checkedAt)}.` : "Not checked yet."}
                </Text>
                {error && <Failure error={new Error(error)} />}
                <Button
                  title="Show a test"
                  icon={BellRing}
                  secondary
                  onPress={background.showTest}
                />
              </>
            ) : (
              <>
                <Failure error={new Error("Android blocks notifications for Releases.")} />
                <Button
                  title="Open Android settings"
                  icon={Settings2}
                  secondary
                  onPress={() => void Linking.openSettings()}
                />
              </>
            )}
          </View>
        )}
      </Group>
    </>
  )
}
