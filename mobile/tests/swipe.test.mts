import test from "node:test"
import assert from "node:assert/strict"
import { swipeAction, wantsSwipe } from "../src/swipe.ts"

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
