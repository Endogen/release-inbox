import test from "node:test"
import assert from "node:assert/strict"
import { leaving, swipeAction } from "../src/swipe.ts"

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

test("a quick flick needs less distance, and pulling back cancels", () => {
  assert.equal(swipeAction(-60, 400, true, -900), "read")
  assert.equal(swipeAction(60, 400, true, 900), "confirm")
  assert.equal(swipeAction(60, 400, false, 900), null)
  assert.equal(swipeAction(-60, 400, true, -300), null)
  assert.equal(swipeAction(-20, 400, true, -3000), null)
  assert.equal(swipeAction(-200, 400, true, 900), null)
  // Never the action of the other side.
  assert.equal(swipeAction(-40, 400, true, 3000), null)
})

test("a released row goes on at the speed of the finger", () => {
  assert.deepEqual(leaving(-200, -2000), { duration: 200, start: 2 })
  assert.deepEqual(leaving(300, 600), { duration: 260, start: 0.52 })
  assert.deepEqual(leaving(300, 0), { duration: 260, start: 0 })
  // Pulled back a little at the end.
  assert.deepEqual(leaving(-300, 50), { duration: 260, start: 0 })
  assert.equal(leaving(50, 5000).duration, 120)
})
