import test from "node:test"
import assert from "node:assert/strict"
import { connect, hasStatus, serverOrigin, webLink, mergePages } from "../src/client.ts"

const host = "https://releases.example.org"

test("connects only to the configured HTTPS server origin", () => {
  assert.equal(serverOrigin(" releases.example.org/ "), host)
  assert.equal(serverOrigin(host + ":8443/"), host + ":8443")
  for (const invalid of [
    "",
    "http://example.org",
    "https://u:p@example.org",
    host + "/api",
    host + "?q=1",
    host + "#test",
    "bad host",
  ]) {
    assert.throws(() => serverOrigin(invalid))
  }
})

test("allows web links in notes but never launches arbitrary URL schemes", () => {
  assert.equal(webLink("docs/guide", host + "/repo/"), host + "/repo/docs/guide")
  for (const link of [
    "javascript:alert(1)",
    "file:///data",
    "intent://settings",
    "https://user@another.example/",
  ]) {
    assert.equal(webLink(link, host), null)
  }
})

test("sends the signed session cookie, scoped search and grouped actions", async (t) => {
  const calls: Request[] = []
  t.mock.method(globalThis, "fetch", async (url, init) => {
    calls.push(new Request(url, init))
    return init.method === "GET"
      ? Response.json({ items: [], total: 0 })
      : new Response(null, { status: 204 })
  })
  const api = connect(host, () => assert.fail())
  const scope = { view: "inbox", search: "C++ & #3" }
  assert.equal((await api.page(scope, 50)).total, 0)
  const list = new URL(calls[0].url)
  assert.equal(list.pathname, "/api/releases")
  assert.equal(list.searchParams.get("q"), scope.search)
  assert.equal(list.searchParams.get("offset"), "50")
  await api.read(5, scope)
  await api.snooze(5, new Date("2030-01-02T09:00:00Z"), null)
  await api.read(4, null)
  assert.equal(calls[1].url, host + "/api/releases/5/read")
  assert.deepEqual(await calls[1].json(), { include_older_in: "inbox", search: scope.search })
  assert.deepEqual(await calls[2].json(), {
    until: "2030-01-02T09:00:00.000Z",
    view: null,
    search: null,
  })
  assert.deepEqual(await calls[3].json(), { include_older_in: null, search: null })
  assert.ok(calls.every((r) => r.credentials === "include"))
})

test("distinguishes login errors, expired sessions and invalid server responses", async (t) => {
  let expired = 0
  const api = connect(host, () => expired++)
  const fetch = t.mock.method(globalThis, "fetch", async () =>
    Response.json({ detail: "Invalid credentials" }, { status: 401 })
  )
  await assert.rejects(api.login("pat", "secret"), /Invalid credentials/)
  assert.equal(expired, 0)
  await assert.rejects(api.detail(3))
  assert.equal(expired, 1)
  fetch.mock.mockImplementation(async () => new Response("<html>wrong host</html>"))
  await assert.rejects(api.me(), /Releases server/)
  fetch.mock.mockImplementation(async () => Response.json({}))
  await assert.rejects(api.login("pat", "secret"), /Releases server/)
})

test("tells an expired session from a server that can’t be reached", async (t) => {
  const api = connect(host, () => {})
  const fetch = t.mock.method(globalThis, "fetch", async () =>
    Response.json({ detail: "Not signed in" }, { status: 401 })
  )
  const failure = () => api.me().then(assert.fail, (error: unknown) => error)
  assert.equal(hasStatus(await failure(), 401), true)
  fetch.mock.mockImplementation(async () => new Response(null, { status: 502 }))
  assert.equal(hasStatus(await failure(), 401), false)
  fetch.mock.mockImplementation(async () => Promise.reject(new TypeError("Network failed")))
  assert.equal(hasStatus(await failure(), 401), false)
})

test("an answer that stops halfway counts as an unreachable server", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] })
  const reading = Promise.withResolvers<void>()
  t.mock.method(globalThis, "fetch", async (_url: string, { signal }: RequestInit) => {
    const pull = (controller: ReadableStreamDefaultController) => {
      signal!.addEventListener("abort", () => controller.error(signal!.reason))
      reading.resolve()
    }
    return new Response(new ReadableStream({ pull }))
  })
  const answer = connect(host, () => {}).preferences()
  const rejected = assert.rejects(answer, /Couldn’t reach the server/)
  await reading.promise
  t.mock.timers.tick(25000)
  await rejected
})

test("deduplicates repositories when a live update shifts page offsets", () => {
  const row = (id: number) => ({ id, repository: { id } })
  const items = mergePages([{ items: [row(4), row(3)] }, { items: [row(3), row(2)] }])
  assert.deepEqual(
    items.map((item) => item.id),
    [4, 3, 2]
  )
})

test("rejects malformed release pages instead of displaying broken rows", async (t) => {
  const api = connect(host, () => assert.fail())
  const scope = { view: "inbox" as const, search: "" }
  const fetch = t.mock.method(globalThis, "fetch", async () =>
    Response.json({ items: [null], total: 1 })
  )
  await assert.rejects(api.page(scope, 0), /Releases server/)
  fetch.mock.mockImplementation(async () => Response.json({ items: [], total: -1 }))
  await assert.rejects(api.page(scope, 0), /Releases server/)
})

test("sign-in sends credentials only to login and sign-out clears the server session", async (t) => {
  const calls: Request[] = []
  t.mock.method(globalThis, "fetch", async (url, init) => {
    calls.push(new Request(url, init))
    return calls.length === 3
      ? new Response(null, { status: 204 })
      : Response.json({ username: "pat" })
  })
  const api = connect(host, () => assert.fail())
  assert.equal((await api.login("pat", "pass")).username, "pat")
  assert.equal((await api.me()).username, "pat")
  await api.logout()
  assert.deepEqual(
    calls.map((r) => [r.url, r.method]),
    [
      ["/login", "POST"],
      ["/me", "GET"],
      ["/logout", "POST"],
    ].map(([p, m]) => [host + "/api/auth" + p, m])
  )
  assert.deepEqual(await calls[0].json(), { username: "pat", password: "pass" })
  assert.equal(calls[1].body, null)
  assert.equal(calls[2].body, null)
})

test("does not fetch an obsolete search when the request is already cancelled", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async () =>
    Response.json({ items: [], total: 0 })
  )
  const api = connect(host, () => assert.fail())
  await assert.rejects(api.page({ view: "hidden", search: "old" }, 0, AbortSignal.abort()))
  assert.equal(fetch.mock.callCount(), 0)
})

test("accepts a populated page and rejects incomplete repositories and tags", async (t) => {
  const scope = { view: "inbox" as const, search: "" }
  const api = connect(host, () => assert.fail())
  const repository = { id: 5, full_name: "team/app" }
  const row = { id: 7, tag_name: "v1", repository }
  const page = { items: [row], total: 1 }
  const fetch = t.mock.method(globalThis, "fetch", async () => Response.json(page))
  assert.deepEqual(await api.page(scope, 0), page)
  for (const payload of [
    { total: 1 },
    { items: [] },
    { items: [{ ...row, repository: null }], total: 1 },
    { items: [{ ...row, repository: { id: 5 } }], total: 1 },
    { items: [{ ...row, repository: { full_name: "app" } }], total: 1 },
    { items: [{ id: 7, repository }], total: 1 },
  ]) {
    fetch.mock.mockImplementation(async () => Response.json(payload))
    await assert.rejects(api.page(scope, 0), /Releases server/)
  }
  fetch.mock.mockImplementation(async () => new Response(null, { status: 204 }))
  await assert.rejects(api.page(scope, 0), /Releases server/)
  fetch.mock.mockImplementation(async () => new Response("offline", { status: 503 }))
  await assert.rejects(api.page(scope, 0), /503/)
})

test("keeps counts filtered and turns notifications off when muting", async (t) => {
  const api = connect(host, () => assert.fail())
  const calls: Request[] = []
  t.mock.method(globalThis, "fetch", async (url, init) => {
    calls.push(new Request(url, init))
    return Response.json({ inbox: 1 })
  })
  assert.equal((await api.counts("a/b & c")).inbox, 1)
  assert.equal(calls[0].url, host + "/api/releases/counts?q=a%2Fb%20%26%20c")
  await api.mute(3, true)
  await api.mute(3, false)
  assert.equal(calls[1].url, host + "/api/repositories/3/notifications")
  assert.deepEqual(await calls[1].json(), { enabled: false })
  assert.deepEqual(await calls[2].json(), { enabled: true })
})

test("gives on-demand summaries time to finish and cleans up request timers", async (t) => {
  const api = connect(host, () => assert.fail())
  const timers = t.mock.method(globalThis, "setTimeout")
  const clear = t.mock.method(globalThis, "clearTimeout")
  t.mock.method(globalThis, "fetch", async () => Response.json({ content: "Summary" }))
  assert.equal((await api.summarize([7, 6])).content, "Summary")
  const timer = timers.mock.calls.find((call) => call.arguments[1] === 120000)
  assert.ok(timer)
  assert.ok(clear.mock.calls.some((call) => call.arguments[0] === timer.result))
})

test("expired snoozes can be marked read when leaving a release", async () => {
  const { isSnoozed } = await import("../src/client.ts")
  assert.equal(isSnoozed(null), false)
  assert.equal(isSnoozed("2000-01-01T00:00:00Z"), false)
  assert.equal(isSnoozed("2100-01-01T00:00:00Z"), true)
})

test("returning a historical version to the inbox leaves its snoozed siblings alone", async (t) => {
  const api = connect(host, () => assert.fail())
  const fetch = t.mock.method(globalThis, "fetch", async () => new Response(null, { status: 204 }))
  await api.unsnooze(5, false)
  await api.unsnooze(6, true)
  assert.equal(
    fetch.mock.calls[0].arguments[0],
    host + "/api/releases/5/snooze?include_group=false"
  )
  assert.equal(fetch.mock.calls[1].arguments[0], host + "/api/releases/6/snooze?include_group=true")
})

test("the snooze expires at its exact deadline", async (t) => {
  const { isSnoozed } = await import("../src/client.ts")
  const until = "2031-02-03T08:30:00.000Z"
  t.mock.method(Date, "now", () => Date.parse(until))
  assert.equal(isSnoozed(until), false)
})

test("combined summaries send only the newest 20 releases without truncating the notes", async (t) => {
  const { summaryReleaseIds } = await import("../../frontend/src/features/summaries/selection.ts")
  const rows = Array.from({ length: 23 }, (_, index) => ({ id: 42 - index }))
  const fetch = t.mock.method(globalThis, "fetch", async () =>
    Response.json({ content: "Summary" })
  )
  const api = connect(host, () => assert.fail())
  await api.summarize(summaryReleaseIds(rows))
  assert.deepEqual(JSON.parse(fetch.mock.calls[0].arguments[1].body), {
    release_ids: rows.slice(0, 20).map((row) => row.id),
  })
  assert.equal(rows.length, 23)
  assert.deepEqual(summaryReleaseIds([{ id: 4 }, { id: 9 }]), [4, 9])
})

test("settings can check channels, send an explicit test and sync the badge preference", async (t) => {
  const calls: Request[] = []
  t.mock.method(globalThis, "fetch", async (url, init) => {
    calls.push(new Request(url, init))
    return Response.json({ delivered: { ntfy: true } })
  })
  const api = connect(host, () => {})
  await api.channels()
  assert.equal(calls.length, 1)
  assert.deepEqual(await api.testNotifications(), { delivered: { ntfy: true } })
  await api.updatePreferences({ app_badge: true })
  assert.deepEqual(
    calls.map((r) => [r.method, new URL(r.url).pathname]),
    [
      ["GET", "/api/notifications/channels"],
      ["POST", "/api/notifications/test"],
      ["PATCH", "/api/preferences"],
    ]
  )
  assert.deepEqual(await calls[2].json(), { app_badge: true })
})
