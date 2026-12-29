import { useCallback, useEffect, useState } from "react"
import {
  ActivityIndicator,
  AppState,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Text,
  View,
} from "react-native"
import { GestureHandlerRootView } from "react-native-gesture-handler"
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context"
import { StatusBar } from "expo-status-bar"
import { focusManager, QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { ArrowRight, Eye, EyeOff, KeyRound, Rocket, Server, UserRound } from "lucide-react-native"
import { connect, hasStatus, type Api } from "./client"
import { Button, Failure, Field, IconButton, styles, useColors, useKeyboardHeight } from "./ui"
import { DisplayProvider, useDarkMode } from "./DisplayProvider"
import { rememberLogin, savedServer } from "./session"
import { forget } from "./background"
import { Inbox } from "./Inbox"
import { UndoProvider } from "./undo"
import { UpdateProvider } from "./AppUpdates"

type Session = { api: Api; username: string }

export function App() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <DisplayProvider>
        <SessionScreen />
      </DisplayProvider>
    </GestureHandlerRootView>
  )
}

function SessionScreen() {
  const dark = useDarkMode()
  const [session, setSession] = useState<Session | null>()
  const expire = useCallback(
    (api: Api) => setSession((current) => (current?.api === api ? null : current)),
    []
  )
  const c = useColors()
  useEffect(() => {
    const listener = AppState.addEventListener("change", (state) =>
      focusManager.setFocused(state === "active")
    )
    return () => listener.remove()
  }, [])
  return (
    <SafeAreaProvider style={{ backgroundColor: c.bg }}>
      <StatusBar style={dark ? "light" : "dark"} />
      <SafeAreaView style={{ flex: 1 }}>
        {session ? (
          <Connected session={session} exit={() => setSession(null)} />
        ) : (
          <SignIn restore={session === undefined} expire={expire} enter={setSession} />
        )}
      </SafeAreaView>
    </SafeAreaProvider>
  )
}

function Connected({ session, exit }: { session: Session; exit: () => void }) {
  // A new server or account gets its own cache, including in-flight requests.
  const [client] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 15000 } } })
  )
  return (
    <QueryClientProvider client={client}>
      <UndoProvider api={session.api}>
        <UpdateProvider>
          <Inbox {...session} exit={exit} />
        </UpdateProvider>
      </UndoProvider>
    </QueryClientProvider>
  )
}

function useSignIn(
  restore: boolean,
  expire: (api: Api) => void,
  enter: (session: Session) => void
) {
  const [address, setAddress] = useState("")
  const [username, setUsername] = useState("")
  const [password, setPassword] = useState("")
  const [busy, setBusy] = useState(false)
  const [restoring, setRestoring] = useState(true)
  const [error, setError] = useState<Error | null>(null)
  // Set while the saved session may still be valid, for example without a connection.
  const [resumable, setResumable] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let active = true
    async function resume() {
      const { origin: saved, signedOut } = await savedServer()
      if (!active || !saved) return
      setAddress(saved)
      if (!restore || signedOut) return
      const api: Api = connect(saved, () => expire(api))
      const user = await api.me()
      if (active) enter({ api, username: user.username })
    }
    void resume()
      .catch((err) => {
        if (!active || hasStatus(err, 401)) return
        setError(err instanceof Error ? err : new Error("Couldn’t restore your session."))
        setResumable(true)
      })
      .finally(() => {
        if (active) setRestoring(false)
      })
    return () => {
      active = false
    }
  }, [attempt, enter, expire, restore])

  function retry() {
    setError(null)
    setResumable(false)
    setRestoring(true)
    setAttempt((count) => count + 1)
  }

  async function submit() {
    setBusy(true)
    setError(null)
    setResumable(false)
    try {
      const api: Api = connect(address, () => expire(api))
      const user = await api.login(username.trim(), password)
      await rememberLogin(api.origin)
      await forget()
      enter({ api, username: user.username })
    } catch (err) {
      setError(err instanceof Error ? err : new Error("Sign-in failed."))
    } finally {
      setBusy(false)
    }
  }
  return {
    address,
    setAddress,
    username,
    setUsername,
    password,
    setPassword,
    busy,
    restoring,
    error,
    retry: resumable ? retry : undefined,
    submit,
  }
}

function SignIn({
  restore,
  expire,
  enter,
}: {
  restore: boolean
  expire: (api: Api) => void
  enter: (session: Session) => void
}) {
  const c = useColors()
  const [visible, setVisible] = useState(false)
  const {
    address,
    setAddress,
    username,
    setUsername,
    password,
    setPassword,
    busy,
    restoring,
    error,
    retry,
    submit,
  } = useSignIn(restore, expire, enter)
  const keyboard = useKeyboardHeight()
  const incomplete = [address.trim(), username.trim(), password].includes("")
  if (restoring) return <ActivityIndicator style={styles.centered} color={c.accent} size="large" />
  return (
    <KeyboardAvoidingView
      style={{ flex: 1, paddingBottom: keyboard }}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          flexGrow: 1,
          justifyContent: "center",
          paddingHorizontal: 26,
          paddingVertical: 32,
        }}
      >
        <View style={{ alignSelf: "center", width: "100%", maxWidth: 420, gap: 18 }}>
          <View
            style={{
              backgroundColor: "#5039ed",
              width: 62,
              height: 62,
              borderRadius: 18,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Rocket size={36} color="white" strokeWidth={2.2} />
          </View>
          <View style={{ gap: 7, marginBottom: 12 }}>
            <Text style={{ color: c.ink, fontSize: 38, fontWeight: "700", letterSpacing: -1.6 }}>
              Releases
            </Text>
            <Text style={[styles.body, { color: c.muted }]}>
              Sign in to your self-hosted release inbox.
            </Text>
          </View>
          <Field
            label="Server address"
            icon={Server}
            placeholder="https://releases.example.com"
            keyboardType="url"
            autoComplete="url"
            value={address}
            onChangeText={setAddress}
          />
          <Field
            label="Username"
            icon={UserRound}
            placeholder="Username"
            autoComplete="username"
            value={username}
            onChangeText={setUsername}
          />
          <Field
            label="Password"
            icon={KeyRound}
            placeholder="Password"
            autoComplete="current-password"
            secureTextEntry={!visible}
            value={password}
            onChangeText={setPassword}
            returnKeyType="go"
            onSubmitEditing={() => {
              if (!busy && !incomplete) void submit()
            }}
            end={
              <IconButton
                label={visible ? "Hide password" : "Show password"}
                icon={visible ? EyeOff : Eye}
                onPress={() => setVisible(!visible)}
              />
            }
          />
          {error && <Failure error={error} retry={retry} />}
          <Button
            style={{ marginTop: 5 }}
            title="Sign in"
            icon={ArrowRight}
            onPress={submit}
            busy={busy}
            disabled={incomplete}
          />
          <Text style={[styles.caption, { color: c.muted, textAlign: "center" }]}>
            Use the credentials configured on your Releases server.
          </Text>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  )
}
