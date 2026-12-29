import test from "node:test"
import assert from "node:assert/strict"
import {
  checkForAlerts,
  parseAlertSettings,
  parseMemory,
  remember,
  rememberSnoozed,
  snoozedNow,
  type Memory,
} from "../src/news.ts"
import { RequestError } from "../src/client.ts"

const now = new Date("2026-06-10T12:00:00Z")
const hours = (count: number) => new Date(now.getTime() + count * 3600_000).toISOString()

let nextId = 1
/** A release of the repository ``repo``, published ``at`` hours from now. */
function release(repo: number, at: number, change: Record<string, unknown> = {}) {
  const { muted = false, ...rest } = change
  return {
    id: nextId++,
    tag_name: `v${at}`,
    name: null,
    prerelease: false,
    breaking: false,
    published_at: hours(at),
    snoozed_until: null,
    older_count: 0,
    repository: {
      id: repo,
      full_name: `owner/repo-${repo}`,
      notifications_muted_at: muted ? hours(-1) : null,
    },
    ...rest,
  }
}
type Row = ReturnType<typeof release>

function server({
  inbox = [] as Row[],
  snoozed = [] as Row[],
  unread = [] as Row[],
  /** Releases that a newer one of their repository hides in the lists. */
  covered = [] as Row[],
  preferences = {},
}) {
  return {
    detail: async (id: number) => {
      const found = covered.find((row) => row.id === id)
      if (!found) throw new RequestError(404, "Release not found")
      return { read_at: null, is_hidden: false, ...found }
    },
    page: async ({ view }: { view: string }) => ({
      items: view === "inbox" ? inbox : snoozed,
      total: 0,
    }),
    unread: async (repo: number) => unread.filter((row) => row.repository.id === repo),
    preferences: async () => ({ prereleases: "show", notify_about: "all", ...preferences }),
  } as never
}

/** The titles and bodies of the notifications, given what was in the inbox before. */
async function alerts(before: Row[], state: Parameters<typeof server>[0], memory?: Memory) {
  const known = memory ?? remember(null, before as never, new Date(hours(-2)))
  const result = await checkForAlerts(server(state), known, now)
  return result.messages.map(({ title, body }) => [title, body])
}

test("the first check tells nothing, and nothing is told twice", async () => {
  const inbox = [release(1, -1), release(2, -90)]
  const first = await checkForAlerts(server({ inbox }), null, now)
  assert.deepEqual(first.messages, [])
  assert.deepEqual(await alerts([], { inbox }, first.memory), [])
})

test("a new release names the repository and opens the release", async () => {
  const fresh = release(1, -0.5, { name: "Summer", breaking: true })
  const known = remember(null, [release(1, -50)] as never, now)
  const { messages } = await checkForAlerts(server({ inbox: [fresh] }), known, now)
  assert.deepEqual(messages, [
    {
      title: "owner/repo-1",
      body: "Summer was released · may contain breaking changes",
      tag: `release-${fresh.id}`,
      release: fresh.id,
    },
  ])
})

test("several new releases share a notification, newest first", async () => {
  const inbox = [4, 2, 3, 1].map((repo) => release(repo, -repo / 10))
  assert.deepEqual(await alerts([], { inbox }), [
    ["4 new releases", "owner/repo-1, owner/repo-2, owner/repo-3 and 1 more"],
  ])
})

test("entries that return without being new stay quiet", async () => {
  const [newest, older] = [release(1, -3), release(1, -30)]
  // The newest was read, so the older one shows. Then the newest is marked as unread again.
  assert.deepEqual(await alerts([newest], { inbox: [older] }), [])
  const memory = remember(remember(null, [newest] as never, now), [older] as never, now)
  assert.deepEqual(await alerts([], { inbox: [newest] }, memory), [])
  // Marked as unread, from a repository that wasn't in the inbox before.
  assert.deepEqual(await alerts([], { inbox: [release(9, -200)] }), [])
})

test("a release that reached the server late is still told", async () => {
  assert.deepEqual(await alerts([], { inbox: [release(1, -8)] }), [
    ["owner/repo-1", "v-8 was released"],
  ])
})

test("mutes, pre-releases and breaking changes follow the server's settings", async () => {
  const inbox = [
    release(1, -1, { muted: true }),
    release(2, -1, { prerelease: true }),
    release(3, -1, { breaking: true }),
    release(4, -1),
  ]
  const titles = async (preferences: object) => (await alerts([], { inbox, preferences }))[0]
  assert.equal((await titles({}))[0], "3 new releases")
  assert.equal((await titles({ prereleases: "mute" }))[1], "owner/repo-3, owner/repo-4")
  assert.equal((await titles({ notify_about: "breaking" }))[0], "owner/repo-3")
})

test("a new release behind a newer pre-release isn't missed", async () => {
  const beta = release(1, -0.5, { prerelease: true, older_count: 2 })
  const unread = [beta, release(1, -1), release(1, -50)]
  const state = { inbox: [beta], unread, preferences: { prereleases: "mute" } }
  assert.deepEqual(await alerts([release(1, -50)], state), [["owner/repo-1", "v-1 was released"]])
})

test("a pre-release that became a release is news", async () => {
  const [beta, stable] = [release(1, -5, { prerelease: true }), release(1, -5)]
  assert.deepEqual(await alerts([beta], { inbox: [stable] }), [
    ["owner/repo-1", "v-5 was released"],
  ])
  assert.deepEqual(await alerts([stable], { inbox: [stable] }), [])
})

test("a snoozed release reminds once it is due, even from a muted repository", async () => {
  const asleep = release(1, -40, { snoozed_until: hours(-0.1), muted: true })
  const first = await checkForAlerts(server({ snoozed: [asleep] }), remember(null, [], now), now)
  assert.deepEqual(first.messages, [])
  const inbox = [{ ...asleep, snoozed_until: null }]
  const second = await checkForAlerts(server({ inbox }), first.memory, now)
  assert.deepEqual(
    second.messages.map(({ title, release }) => [title, release]),
    [["Back from snooze: owner/repo-1", asleep.id]]
  )
  assert.deepEqual(await alerts([], { inbox }, second.memory), [])
})

test("ending a snooze early doesn't remind", async () => {
  const asleep = release(1, -40, { snoozed_until: hours(5) })
  const { memory } = await checkForAlerts(server({ snoozed: [asleep] }), null, now)
  assert.deepEqual(await alerts([], { inbox: [asleep] }, memory), [])
})

test("a snoozed release reminds although a newer one covers it", async () => {
  const until = hours(-0.1)
  const asleep = release(1, -40, { snoozed_until: until })
  const memory = rememberSnoozed(remember(null, [], now), { [asleep.id]: until })
  const back = { ...asleep, snoozed_until: null }
  const inbox = [release(1, -30, { older_count: 1 })]
  const reminders = async (covered: Row[], entries = inbox) =>
    (await checkForAlerts(server({ inbox: entries, covered }), memory, now)).messages
      .filter(({ tag }) => tag.startsWith("snooze"))
      .map(({ title, release }) => [title, release])
  assert.deepEqual(await reminders([back]), [["Back from snooze: owner/repo-1", asleep.id]])
  // Read, hidden or deleted meanwhile.
  assert.deepEqual(await reminders([{ ...back, read_at: hours(-1) } as never]), [])
  assert.deepEqual(await reminders([{ ...back, is_hidden: true } as never]), [])
  assert.deepEqual(await reminders([]), [])
})

test("a snoozed release is remembered while a later snooze covers it", async () => {
  const [first, second] = [
    release(1, -40, { snoozed_until: hours(2) }),
    release(1, -30, { snoozed_until: hours(50) }),
  ]
  const known = rememberSnoozed(remember(null, [], now), { [first.id]: hours(2) })
  const { memory } = await checkForAlerts(
    server({ snoozed: [second], covered: [first] }),
    known,
    now
  )
  assert.deepEqual(memory.snoozed, { [first.id]: hours(2), [second.id]: hours(50) })
  // Its snooze ended early.
  const ended = server({ snoozed: [second], covered: [{ ...first, snoozed_until: null }] })
  assert.deepEqual(Object.keys((await checkForAlerts(ended, known, now)).memory.snoozed), [
    String(second.id),
  ])
})

test("a snooze that ended while the app was open reminds unless the entry was seen", async () => {
  const asleep = release(1, -40, { snoozed_until: hours(-0.1) })
  const before = rememberSnoozed(remember(null, [], now), { [asleep.id]: hours(-0.1) })
  const left = rememberSnoozed(before, await snoozedNow(server({}), before, [], now))
  const inbox = [{ ...asleep, snoozed_until: null }]
  assert.equal((await alerts([], { inbox }, left))[0]?.[0], "Back from snooze: owner/repo-1")
  assert.deepEqual(await alerts([], { inbox }, remember(left, inbox as never, now)), [])
})

test("a release that was snoozed before this phone knew it isn't new afterwards", async () => {
  const asleep = release(1, -1, { snoozed_until: hours(5) })
  const state = server({ snoozed: [asleep] })
  const { memory } = await checkForAlerts(state, remember(null, [], new Date(hours(-2))), now)
  assert.deepEqual(await alerts([], { inbox: [{ ...asleep, snoozed_until: null }] }, memory), [])
})

test("missing and damaged data start over", () => {
  const off = { enabled: false, checkedAt: null, error: null, signedOut: false }
  for (const stored of [null, "{", "[]", "3", '{"enabled":"yes"}'])
    assert.deepEqual(parseAlertSettings(stored), off)
  for (const stored of [null, "{", "[]", '{"since":"x"}']) assert.equal(parseMemory(stored), null)
  const memory = remember(null, [release(1, 0)] as never, now)
  assert.deepEqual(parseMemory(JSON.stringify(memory)), memory)
})
