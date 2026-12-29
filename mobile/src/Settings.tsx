import { useEffect } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Alert, BackHandler, ScrollView, Text, View } from "react-native"
import { Bell, BellOff, EyeOff, LogOut, TriangleAlert, X } from "lucide-react-native"
import type { Api, Preferences } from "./client"
import { AlertSettingsGroup } from "./Alerts"
import { UpdateSettingsGroup } from "./AppUpdates"
import { endCheck, forget } from "./background"
import { DisplaySettings, Toggle } from "./DisplaySettings"
import { signOut } from "./session"
import { Channels } from "./Channels"
import { useUndo } from "./undo"
import { expo } from "../app.json"
import { Failure, Group, IconButton, Option, styles, useColors } from "./ui"

export function Settings({
  api,
  username,
  exit,
  close,
}: {
  api: Api
  username: string
  exit: () => void
  close: () => void
}) {
  const c = useColors()
  useEffect(() => {
    const back = BackHandler.addEventListener("hardwareBackPress", () => {
      close()
      return true
    })
    return () => back.remove()
  }, [close])
  const cache = useQueryClient()
  const { queue } = useUndo()
  const prefs = useQuery({ queryKey: ["preferences"], queryFn: api.preferences, staleTime: 0 })
  const save = useMutation({
    mutationFn: api.updatePreferences,
    onSuccess: (data) => {
      cache.setQueryData(["preferences"], data)
      void cache.invalidateQueries({ queryKey: ["releases"] })
    },
    onError: (error) => Alert.alert("Couldn’t save settings", error.message),
  })
  const logout = useMutation({
    mutationFn: async () => {
      // Actions waiting for undo need the session.
      await queue.flush()
      // A check that still runs would report the ended session.
      endCheck()
      await signOut(api)
      await forget()
    },
    onSuccess: exit,
    onError: (error) => Alert.alert("Couldn’t sign out", error.message),
  })
  return (
    <View style={styles.page}>
      <View style={[styles.bar, { paddingLeft: 20 }]}>
        <Text style={[styles.heading, { color: c.ink, flex: 1 }]}>Settings</Text>
        <IconButton label="Close settings" icon={X} onPress={close} />
      </View>
      <ScrollView contentContainerStyle={{ padding: 18, gap: 16 }}>
        {prefs.error && <Failure error={prefs.error} retry={() => prefs.refetch()} />}
        {prefs.data && (
          <PreferencesForm value={prefs.data} update={save.mutate} busy={save.isPending} />
        )}
        <AlertSettingsGroup />
        <Channels api={api} />
        <DisplaySettings />
        <UpdateSettingsGroup />
        <Text style={[styles.label, { color: c.muted }]}>Account</Text>
        <Group>
          <View style={{ padding: 16, gap: 4 }}>
            <Text style={[styles.title, { color: c.ink }]}>{username}</Text>
            <Text style={{ color: c.muted }}>{api.origin}</Text>
          </View>
          <Option
            icon={LogOut}
            title="Sign out"
            danger
            disabled={logout.isPending}
            onPress={() => logout.mutate()}
          />
        </Group>
        <Text style={[styles.caption, { color: c.muted, textAlign: "center" }]}>
          Releases v{expo.version}
        </Text>
      </ScrollView>
    </View>
  )
}

const prereleaseOptions = [
  { mode: "show", title: "Show normally", icon: Bell },
  { mode: "mute", title: "Show without alerts", icon: BellOff },
  { mode: "hide", title: "Move to Hidden", icon: EyeOff },
] as const

function PreferencesForm({
  value,
  update,
  busy,
}: {
  value: Preferences
  update: (changes: Partial<Preferences>) => void
  busy: boolean
}) {
  const c = useColors()
  const label = [styles.label, { color: c.muted }]
  return (
    <>
      <Text style={label}>Inbox</Text>
      <Group>
        <Toggle
          title="Mark as read after viewing"
          description="When you close a release"
          value={value.mark_read_after_viewing}
          disabled={busy}
          change={(mark_read_after_viewing) => update({ mark_read_after_viewing })}
        />
        <Toggle
          title="Count on the app icon"
          description="Sync the inbox count with supported web and desktop apps"
          value={value.app_badge}
          disabled={busy}
          change={(app_badge) => update({ app_badge })}
        />
      </Group>
      <Text style={label}>Pre-releases</Text>
      <Group>
        {prereleaseOptions.map(({ mode, title, icon }) => (
          <Option
            key={mode}
            title={title}
            icon={icon}
            selected={value.prereleases === mode}
            disabled={busy}
            onPress={() => update({ prereleases: mode })}
          />
        ))}
      </Group>
      <Text style={label}>Notify me about</Text>
      <Group>
        <Option
          title="All releases"
          icon={Bell}
          disabled={busy}
          selected={value.notify_about === "all"}
          onPress={() => update({ notify_about: "all" })}
        />
        <Option
          title="Breaking changes only"
          icon={TriangleAlert}
          disabled={busy}
          selected={value.notify_about === "breaking"}
          onPress={() => update({ notify_about: "breaking" })}
        />
      </Group>
      <Text style={[styles.caption, { color: c.muted }]}>
        These settings apply across your devices and to every way of being notified.
      </Text>
    </>
  )
}
