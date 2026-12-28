import test from "node:test"
import assert from "node:assert/strict"
import { dismissSwipe, swipeAction, wantsSwipe } from "../src/swipe.ts"

test("horizontal swipes leave taps, vertical scroll and diagonals alone", () => {
  assert.equal(wantsSwipe(10, 0), false)
  assert.equal(wantsSwipe(20, -20), false)
  assert.equal(wantsSwipe(-15, 50), false)
  assert.equal(wantsSwipe(-25, 4), true)
  assert.equal(wantsSwipe(32, -4), true)
})

test("swipe left marks read, swipe right asks before unsubscribing", () => {
  assert.equal(swipeAction(-112, 320, false), "read")
  assert.equal(swipeAction(112, 320, true), "confirm")
  assert.equal(swipeAction(112, 320, false), null)
  assert.equal(swipeAction(0, 0, true), null)
  assert.equal(swipeAction(-111, 320, true), null)
  assert.equal(swipeAction(111, 320, true), null)
  assert.equal(swipeAction(-140, 740, true), "read")
  assert.equal(swipeAction(139, 740, true), null)
})

test("a successful swipe finishes moving off its own edge before refreshing", async () => {
  for (const [action, target] of [
    ["read", -380],
    ["confirm", 380],
  ] as const) {
    const events: (string | number)[] = []
    const slide = Promise.withResolvers<void>()
    const result = dismissSwipe(
      action,
      380,
      (distance: number) => {
        events.push(distance)
        return slide.promise
      },
      async () => {
        events.push("write")
      }
    ).then(() => events.push("refresh"))
    await new Promise((resolve) => setImmediate(resolve))
    assert.deepEqual(events, [target, "write"])
    slide.resolve()
    await result
    assert.deepEqual(events, [target, "write", "refresh"])
  }
})

test("failed writes reject the swipe so the row can return", async () => {
  const write = Promise.withResolvers<void>()
  const dismissal = dismissSwipe(
    "read",
    360,
    async () => {},
    () => write.promise
  )
  await new Promise((resolve) => setImmediate(resolve))
  write.reject(new Error("offline"))
  await assert.rejects(dismissal, /offline/)
})
