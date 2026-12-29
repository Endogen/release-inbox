/** Looks for new releases while the app is closed. */

import { requireNativeModule, type NativeModule } from "expo"
import * as BackgroundTask from "expo-background-task"
import * as SecureStore from "expo-secure-store"
import * as TaskManager from "expo-task-manager"
import {
  checkForAlerts,
  listAll,
  parseAlertSettings,
  parseMemory,
  remember,
  rememberSnoozed,
  snoozedNow,
  type AlertSettings,
  type Memory,
} from "./news"
import { connect, hasStatus, type Api, type Release } from "./client"
import { savedServer } from "./session"

const TASK = "release-alerts"
/** Android doesn't run them more often. */
const INTERVAL_MINUTES = 15
const settingsKey = "releases.alerts"
const memoryKey = "releases.alerts.memory"
const INBOX = "inbox"

declare class ReleaseAlerts extends NativeModule<{ onOpen: () => void }> {
  allowed(): boolean
  show(title: string, body: string, tag: string, target: string): void
  clear(): void
  takeTarget(): string | null
}

const native = requireNativeModule<ReleaseAlerts>("ReleaseAlerts")

export const supported: boolean = true

function read(key: string) {
  try {
    return SecureStore.getItem(key)
  } catch {
    return null
  }
}

let settings: AlertSettings | undefined
const listeners = new Set<() => void>()

export function alertSettings(): AlertSettings {
  settings ??= parseAlertSettings(read(settingsKey))
  return settings
}

export function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

async function save(change: Partial<AlertSettings>) {
  settings = { ...alertSettings(), ...change }
  listeners.forEach((listener) => listener())
  await SecureStore.setItemAsync(settingsKey, JSON.stringify(settings))
}

const loadMemory = () => parseMemory(read(memoryKey))
const saveMemory = (memory: Memory) => SecureStore.setItemAsync(memoryKey, JSON.stringify(memory))

let last: Promise<unknown> = Promise.resolve()

/** Runs one after the other what reads and changes the memory. */
function inOrder<T>(run: () => Promise<T>): Promise<T> {
  const result = last.then(run)
  last = result.catch(() => {})
  return result
}

/** Counts the ends of checks, so that one that is still running notices. */
let ended = 0

/** Drops the result of a check that waits or runs, for example before signing out. */
export function endCheck() {
  ended += 1
}

function check() {
  const started = ended
  return inOrder(() => runCheck(() => started !== ended || !alertSettings().enabled))
}

async function runCheck(isOver: () => boolean) {
  const { signedOut } = alertSettings()
  const server = await savedServer()
  if (isOver() || !server.origin || server.signedOut) return
  try {
    const { messages, memory } = await checkForAlerts(
      connect(server.origin, () => {}),
      loadMemory(),
      new Date()
    )
    if (isOver()) return
    // Saved first: a problem here must not repeat the same alerts at every check.
    await saveMemory(memory)
    if (isOver()) return
    for (const { title, body, tag, release } of messages)
      native.show(title, body, tag, String(release ?? INBOX))
    await save({ checkedAt: new Date().toISOString(), error: null, signedOut: false })
  } catch (error) {
    if (isOver()) return
    const expired = hasStatus(error, 401)
    if (expired && !signedOut)
      native.show(
        "You’re signed out",
        "Sign in again to be notified about new releases.",
        "signed-out",
        INBOX
      )
    const message = error instanceof Error ? error.message : "The check failed."
    await save({
      checkedAt: new Date().toISOString(),
      error: message,
      signedOut: signedOut || expired,
    })
  }
}

TaskManager.defineTask(TASK, async () => {
  // The next check is only planned after this one, so it must not fail.
  await check().catch(() => {})
  return BackgroundTask.BackgroundTaskResult.Success
})

export const allowed = () => native.allowed()

export function showTest() {
  native.show(
    "Notifications are on",
    "You’ll be notified here when a new release is published.",
    "test",
    INBOX
  )
}

const register = () => BackgroundTask.registerTaskAsync(TASK, { minimumInterval: INTERVAL_MINUTES })

export async function setAlerts(enabled: boolean) {
  if (!enabled) {
    await save({ enabled })
    await forget()
    return
  }
  await register()
  await save({ enabled, checkedAt: null, error: null })
  // What is in the inbox now isn't news.
  await check()
}

/** Continues the checks once the user is signed in. */
export async function resume() {
  if (alertSettings().enabled) await register()
}

/** Ends the checks until ``resume``. Another account has other releases. */
export async function forget() {
  endCheck()
  await BackgroundTask.unregisterTaskAsync(TASK)
  native.clear()
  await inOrder(async () => {
    await SecureStore.deleteItemAsync(memoryKey)
    await save({ checkedAt: null, error: null, signedOut: false })
  })
}

/**
 * The user doesn't need an alert about what they have seen in the inbox. Only the ``whole``
 * inbox can stand in for the first check: the rest would count as new.
 */
export async function rememberInbox(releases: Release[], whole: boolean) {
  if (!alertSettings().enabled) return
  await inOrder(async () => {
    const memory = loadMemory()
    if (memory || whole) await saveMemory(remember(memory, releases, new Date()))
  })
}

/** Notes when snoozed entries come back, as the next check may be later than that. */
export async function rememberSnoozes(api: Api) {
  if (!alertSettings().enabled) return
  await inOrder(async () => {
    const memory = loadMemory()
    if (!memory) return
    const started = ended
    const listed = await listAll(api, "snoozed")
    const snoozed = await snoozedNow(api, memory, listed, new Date())
    if (started === ended) await saveMemory(rememberSnoozed(memory, snoozed))
  })
}

/** Calls ``open`` with the release of an opened notification, or null for the inbox. */
export function onOpened(open: (release: number | null) => void) {
  const take = () => {
    const target = native.takeTarget()
    if (target !== null) open(target === INBOX ? null : Number(target))
  }
  take()
  const listener = native.addListener("onOpen", take)
  return () => listener.remove()
}
