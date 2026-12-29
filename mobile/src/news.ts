import type { Api, Preferences, Release, ReleaseListItem } from "./client"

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

/** Adds what the user has seen in the inbox. */
export function remember(memory: Memory | null, inbox: Release[], now: Date): Memory {
  const repositories = { ...memory?.repositories }
  for (const { repository, published_at: publishedAt, prerelease } of inbox) {
    const known = repositories[repository.id]
    if (known && Date.parse(known.publishedAt) > Date.parse(publishedAt)) continue
    repositories[repository.id] = { publishedAt, prerelease }
  }
  return {
    since: memory?.since ?? now.toISOString(),
    repositories,
    snoozed: memory?.snoozed ?? {},
  }
}

export function rememberSnoozed(memory: Memory, snoozed: Release[]): Memory {
  const entries = snoozed.flatMap(({ id, snoozed_until: until }) => (until ? [[id, until]] : []))
  return { ...memory, snoozed: Object.fromEntries(entries) }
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

/** Compares the server's inbox with what is known. The first check only takes note. */
export async function checkForAlerts(api: Api, memory: Memory | null, now: Date) {
  const [inbox, snoozed, preferences] = await Promise.all([
    listAll(api, "inbox"),
    listAll(api, "snoozed"),
    api.preferences(),
  ])
  const messages: AlertMessage[] = []
  if (memory) {
    const found = await Promise.all(inbox.map((entry) => newInEntry(api, memory, entry)))
    const fresh = found
      .flat()
      .filter((release) => wanted(release, preferences))
      .sort((a, b) => Date.parse(b.published_at) - Date.parse(a.published_at))
    const woken = inbox.filter(
      ({ id }) => id in memory.snoozed && Date.parse(memory.snoozed[id]) <= now.getTime()
    )
    // A reminder is enough for a release that is both.
    const reminded = new Set(woken.map(({ id }) => id))
    for (const message of [
      newReleasesMessage(fresh.filter(({ id }) => !reminded.has(id))),
      snoozeEndedMessage(woken),
    ])
      if (message) messages.push(message)
  }
  return { messages, memory: rememberSnoozed(remember(memory, inbox, now), snoozed) }
}
