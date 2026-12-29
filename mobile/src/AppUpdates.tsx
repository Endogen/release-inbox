import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react"
import { AccessibilityInfo, Alert, Platform, Text, View } from "react-native"
import { useQuery } from "@tanstack/react-query"
import * as SecureStore from "expo-secure-store"
import { Download, RefreshCw } from "lucide-react-native"
import { expo } from "../app.json"
import { ActionBar } from "./ActionBar"
import { Toggle } from "./DisplaySettings"
import { Button, Failure, Group, openLink, styles, useColors } from "./ui"
import { checkForUpdate, parseUpdateSettings, updateId, type UpdateSettings } from "./updates"
import { useUndoNotice } from "./undo"

const settingsKey = "releases.updates"
const installed = { version: expo.version, build: expo.android.versionCode }

function load() {
  try {
    return SecureStore.getItem(settingsKey)
  } catch {
    return null
  }
}

function useAppUpdates() {
  const [settings, setSettings] = useState(() => parseUpdateSettings(load()))
  // Turning the setting on applies from the next start.
  const [enabled] = useState(settings.checkAtStartup)
  const check = useQuery({
    queryKey: ["app-update"],
    queryFn: ({ signal }) => checkForUpdate(installed, signal),
    enabled,
    staleTime: Infinity,
    gcTime: Infinity,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retryOnMount: false,
  })
  function save(change: Partial<UpdateSettings>) {
    const next = { ...settings, ...change }
    setSettings(next)
    try {
      SecureStore.setItem(settingsKey, JSON.stringify(next))
    } catch {
      Alert.alert("Couldn’t save update settings")
    }
  }
  return { settings, save, check }
}

const UpdateContext = createContext<ReturnType<typeof useAppUpdates> | null>(null)

function Provider({ children }: { children: ReactNode }) {
  return <UpdateContext value={useAppUpdates()}>{children}</UpdateContext>
}

/** Only Android is distributed through GitHub. Elsewhere, the components show nothing. */
export function UpdateProvider({ children }: { children: ReactNode }) {
  return Platform.OS === "android" ? <Provider>{children}</Provider> : children
}

const describe = ({ version, build }: { version: string; build: number | null }) =>
  build === null ? `Version ${version}` : `Version ${version} (build ${build})`

/** Tells about an update found at startup, unless an action can be undone in its place. */
export function UpdateBar() {
  const updates = useContext(UpdateContext)
  return updates && <Notice {...updates} />
}

function Notice({ settings, save, check }: ReturnType<typeof useAppUpdates>) {
  const undo = useUndoNotice()
  const [opened, setOpened] = useState(false)
  const update = check.data
  const wanted =
    update && settings.checkAtStartup && !opened && settings.dismissed !== updateId(update)
  const notice = useMemo(
    () => (wanted ? { message: "Update available", detail: describe(update), update } : undefined),
    [update, wanted]
  )
  useEffect(() => {
    if (notice) AccessibilityInfo.announceForAccessibility(`${notice.message}, ${notice.detail}`)
  }, [notice])
  return (
    <ActionBar
      notice={undo ? undefined : notice}
      action="Download"
      onAction={({ update }) => {
        setOpened(true)
        openLink(update.download)
      }}
      onDismiss={({ update }) => save({ dismissed: updateId(update) })}
    />
  )
}

export function UpdateSettingsGroup() {
  const updates = useContext(UpdateContext)
  return updates && <Form {...updates} />
}

function Form({ settings, save, check }: ReturnType<typeof useAppUpdates>) {
  const c = useColors()
  const update = check.data
  return (
    <>
      <Text style={[styles.label, { color: c.muted }]}>App updates</Text>
      <Group>
        <Toggle
          title="Check at startup"
          description="Tell me when GitHub has a newer version"
          value={settings.checkAtStartup}
          change={(checkAtStartup) => save({ checkAtStartup })}
        />
        <View style={{ padding: 16, gap: 12 }}>
          <View accessibilityLiveRegion="polite" style={{ gap: 4 }}>
            <Text style={[styles.title, { color: c.ink }]}>
              {update ? "Update available" : describe(installed)}
            </Text>
            <Text style={[styles.caption, { color: c.muted }]}>
              {update
                ? `${describe(update)}. Your browser downloads the APK; open it to install.`
                : check.isFetching
                  ? "Checking GitHub…"
                  : check.isSuccess
                    ? "You have the latest version."
                    : "Not checked yet."}
            </Text>
          </View>
          {check.error && !check.isFetching && <Failure error={check.error} />}
          {update ? (
            <>
              <Button
                title="Download update"
                icon={Download}
                onPress={() => openLink(update.download)}
              />
              <Button title="Release notes" secondary onPress={() => openLink(update.notes)} />
            </>
          ) : (
            <Button
              title="Check for updates"
              icon={RefreshCw}
              secondary
              busy={check.isFetching}
              onPress={() => void check.refetch()}
            />
          )}
        </View>
      </Group>
    </>
  )
}
