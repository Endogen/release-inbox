import test from "node:test"
import assert from "node:assert/strict"
import {
  DeferredActionQueue,
  hiddenRepositories,
} from "../../frontend/src/features/releases/deferred-actions/queue.ts"
import { readLater, unsubscribeLater } from "../src/deferred.ts"
import { Notices } from "../src/notices.ts"
import type { Release } from "../src/client.ts"

const release = { id: 7, repository: { id: 3, full_name: "expo/expo" } } as Release
const notice = (id: string) => ({ id, message: id, detail: "", undo: () => {} })

test("marking an entry as read covers what the entry stands for in its folder", () => {
  const action = readLater(release, { view: "inbox", search: "expo" }, 2)
  assert.equal(action.path, "/releases/7/read")
  assert.deepEqual(action.body, { include_older_in: "inbox", search: "expo" })
  assert.equal(action.message, "Marked 3 as read")
  assert.equal(action.hideFrom, "inbox")
})

test("only actions on unread entries take them out of the list", () => {
  assert.equal(
    unsubscribeLater(release.repository, { view: "snoozed", search: "" }).hideFrom,
    "snoozed"
  )
  assert.equal(unsubscribeLater(release.repository, { view: "read", search: "" }).hideFrom, null)
  assert.equal(readLater(release, { view: "hidden", search: "" }, 0).hideFrom, null)
  assert.equal(readLater(release, null, 0).hideFrom, null)
})

test("undoing brings the entry back without contacting the server", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] })
  const commit = t.mock.fn(async () => {})
  const queue = new DeferredActionQueue({ commit }, 6000)
  const action = readLater(release, { view: "inbox", search: "" }, 0)
  queue.schedule(action)
  assert.deepEqual([...hiddenRepositories(queue.getSnapshot(), "inbox")], [3])
  queue.undo(action.id)
  t.mock.timers.tick(6000)
  assert.equal(hiddenRepositories(queue.getSnapshot(), "inbox").size, 0)
  assert.equal(commit.mock.callCount(), 0)

  queue.schedule(action)
  t.mock.timers.tick(6000)
  assert.equal(commit.mock.callCount(), 1)
})

test("the newest action can be undone first, then the ones before it", () => {
  const notices = new Notices()
  notices.show(notice("first"))
  notices.show(notice("second"))
  assert.equal(notices.getSnapshot()?.id, "second")
  notices.hide("second")
  assert.equal(notices.getSnapshot()?.id, "first")
  notices.hide("first")
  assert.equal(notices.getSnapshot(), undefined)
})

test("repeating an action restarts its time to undo", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] })
  const notices = new Notices()
  notices.show(notice("mute"), 6000)
  t.mock.timers.tick(5000)
  notices.show(notice("mute"), 6000)
  t.mock.timers.tick(5000)
  assert.equal(notices.getSnapshot()?.id, "mute")
  t.mock.timers.tick(1000)
  assert.equal(notices.getSnapshot(), undefined)
})
