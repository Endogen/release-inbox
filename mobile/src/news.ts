import {
  hasStatus,
  isSnoozed,
  type Api,
  type Preferences,
  type Release,
  type ReleaseListItem,
} from "./client.ts"

const DAY = 24 * 60 * 60 * 1000
const MAX_NAMES = 3
/** The server's limit for a page. */
const PAGE = 200

export interface AlertSettings {
  enabled: boolean
  /** The last check in the background. */
  checkedAt: string | null
  error: string | null
  /** The session ended, and the user was told. Reset by the next check that works. */
  signedOut: boolean
}

/** What the user has been told about, to recognise what is new. */
export interface Memory {
  /** When this phone started to look for releases. */
  since: string
  /** The newest known release of each repository. */
  repositories: Record<string, { publishedAt: string; prerelease: boolean }>
  /** When the entries in Snoozed come back, by release. */
  snoozed: Record<string, string>
}

export interface AlertMessage {
  title: string
  body: string
  /** Notifications with the same tag replace each other. */
  tag: string
  /** The release to open, or null for the inbox. */
  release: number | null
}

function parse(stored: string | null): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(stored ?? "null")
    return typeof value === "object" ? (value as Record<string, unknown> | null) : null
  } catch {
    // Invalid data is treated like none.
    return null
  }
}

const textOrNull = (value: unknown) => (typeof value === "string" ? value : null)

export function parseAlertSettings(stored: string | null): AlertSettings {
  const saved = parse(stored)
  return {
    enabled: saved?.enabled === true,
    checkedAt: textOrNull(saved?.checkedAt),
    error: textOrNull(saved?.error),
    signedOut: saved?.signedOut === true,
  }
}

export function parseMemory(stored: string | null): Memory | null {
  const saved = parse(stored)
  if (typeof saved?.since !== "string" || !saved.repositories || !saved.snoozed) return null
  return saved as unknown as Memory
}

function isNew(memory: Memory, release: Release) {
  const known = memory.repositories[release.repository.id]
  const published = Date.parse(release.published_at)
  // The server learns about a release some time after it was published.
  if (!known) return published > Date.parse(memory.since) - DAY
  const newer = published - Date.parse(known.publishedAt)
  // A pre-release that became a release is news.
  return newer > 0 || (newer === 0 && known.prerelease && !release.prerelease)
}

/** Adds what the user has seen. An entry in the inbox needs no reminder any more. */
export function remember(memory: Memory | null, seen: Release[], now: Date): Memory {
  const repositories = { ...memory?.repositories }
  const snoozed = { ...memory?.snoozed }
  for (const { id, repository, published_at: publishedAt, prerelease } of seen) {
    delete snoozed[id]
    const known = repositories[repository.id]
    if (known && Date.parse(known.publishedAt) > Date.parse(publishedAt)) continue
    repositories[repository.id] = { publishedAt, prerelease }
  }
  return { since: memory?.since ?? now.toISOString(), repositories, snoozed }
}

export function rememberSnoozed(memory: Memory, snoozed: Memory["snoozed"]): Memory {
  return { ...memory, snoozed }
}

const isDue = (until: string, now: Date) => Date.parse(until) <= now.getTime()

/** The release, or null if it was deleted. */
async function find(api: Api, id: string) {
  try {
    return await api.detail(Number(id))
  } catch (error) {
    if (hasStatus(error, 404)) return null
    throw error
  }
}

/**
 * When snoozed releases come back: the ones in the Snoozed folder, and known ones it doesn't
 * list, because it only shows the newest release of each repository. Those that are due stay
 * until the user was reminded or has seen them.
 */
export async function snoozedNow(api: Api, memory: Memory | null, listed: Release[], now: Date) {
  const snoozed: Memory["snoozed"] = {}
  for (const { id, snoozed_until: until } of listed) if (until) snoozed[id] = until
  const missing = Object.entries(memory?.snoozed ?? {}).filter(([id]) => !(id in snoozed))
  await Promise.all(
    missing.map(async ([id, until]) => {
      const current = isDue(until, now) ? until : (await find(api, id))?.snoozed_until
      if (current) snoozed[id] = current
    })
  )
  return snoozed
}

/** The same choice as the server's for its own notifications. */
function wanted(release: Release, { prereleases, notify_about }: Preferences) {
  return (
    !release.repository.notifications_muted_at &&
    (prereleases === "show" || !release.prerelease) &&
    (notify_about === "all" || release.breaking)
  )
}

const names = (releases: Release[]) => {
  const listed = releases.slice(0, MAX_NAMES).map(({ repository }) => repository.full_name)
  const more = releases.length - listed.length
  return listed.join(", ") + (more ? ` and ${more} more` : "")
}

const nameOf = (release: Release) => release.name || release.tag_name

export function newReleasesMessage(releases: Release[]): AlertMessage | null {
  const [first] = releases
  if (!first) return null
  if (releases.length > 1)
    return {
      title: `${releases.length} new releases`,
      body: names(releases),
      tag: `releases-${first.id}`,
      release: null,
    }
  return {
    title: first.repository.full_name,
    body:
      `${nameOf(first)} was released` + (first.breaking ? " · may contain breaking changes" : ""),
    tag: `release-${first.id}`,
    release: first.id,
  }
}

export function snoozeEndedMessage(releases: Release[]): AlertMessage | null {
  const [first] = releases
  if (!first) return null
  if (releases.length > 1)
    return {
      title: `${releases.length} snoozed releases are back`,
      body: names(releases),
      tag: `snooze-${first.id}`,
      release: null,
    }
  return {
    title: `Back from snooze: ${first.repository.full_name}`,
    body: nameOf(first),
    tag: `snooze-${first.id}`,
    release: first.id,
  }
}

/** The entries of a folder. More than the server's limit are left out, which are the oldest. */
export async function listAll(api: Api, view: "inbox" | "snoozed") {
  return (await api.page({ view, search: "" }, 0, undefined, PAGE)).items
}

/** All new releases of an entry in the inbox, which only shows the newest one. */
async function newInEntry(api: Api, memory: Memory, entry: ReleaseListItem): Promise<Release[]> {
  if (!isNew(memory, entry)) return []
  if (!entry.older_count) return [entry]
  const unread = await api.unread(entry.repository.id, "")
  return unread.filter((release) => isNew(memory, release))
}

/** Snoozed releases that are back in the inbox: the newest one of each repository. */
async function wokenReleases(api: Api, inbox: Release[], due: string[]) {
  const releases = await Promise.all(
    due.map(async (id) => {
      const entry = inbox.find((release) => String(release.id) === id)
      if (entry) return entry
      const release = await find(api, id)
      if (!release || release.read_at || release.is_hidden) return null
      return isSnoozed(release.snoozed_until) ? null : release
    })
  )
  const newest = new Map<number, Release>()
  for (const release of releases.filter((release) => release !== null).sort(newestFirst))
    if (!newest.has(release.repository.id)) newest.set(release.repository.id, release)
  return [...newest.values()]
}

const newestFirst = (a: Release, b: Release) =>
  Date.parse(b.published_at) - Date.parse(a.published_at)

/** Compares the server's inbox with what is known. The first check only takes note. */
export async function checkForAlerts(api: Api, memory: Memory | null, now: Date) {
  const [inbox, listed, preferences] = await Promise.all([
    listAll(api, "inbox"),
    listAll(api, "snoozed"),
    api.preferences(),
  ])
  const snoozed = await snoozedNow(api, memory, listed, now)
  const messages: AlertMessage[] = []
  if (memory) {
    const found = await Promise.all(inbox.map((entry) => newInEntry(api, memory, entry)))
    const fresh = found
      .flat()
      .filter((release) => wanted(release, preferences))
      .sort(newestFirst)
    // The server's clock decides about those it still lists as snoozed.
    const waiting = new Set(listed.map(({ id }) => String(id)))
    const due = Object.keys(snoozed).filter((id) => !waiting.has(id) && isDue(snoozed[id], now))
    const woken = await wokenReleases(api, inbox, due)
    due.forEach((id) => delete snoozed[id])
    // A reminder is enough for a release that is both.
    const reminded = new Set(woken.map(({ id }) => id))
    for (const message of [
      newReleasesMessage(fresh.filter(({ id }) => !reminded.has(id))),
      snoozeEndedMessage(woken),
    ])
      if (message) messages.push(message)
  }
  return {
    messages,
    memory: rememberSnoozed(remember(memory, [...inbox, ...listed], now), snoozed),
  }
}
