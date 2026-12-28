import test from "node:test"
import assert from "node:assert/strict"
import { openingTab, savedTheme } from "../src/display.ts"

test("default release tab falls back to notes when combined changes are unavailable", () => {
  assert.equal(openingTab("changes", true), "What’s new")
  assert.equal(openingTab("changes", false), "Notes")
  assert.equal(openingTab("notes", true), "Notes")
  assert.equal(openingTab("readme", true), "README")
  assert.equal(openingTab("readme", false), "README")
})

test("invalid or absent local theme follows the device", () => {
  assert.equal(savedTheme(null), "system")
  assert.equal(savedTheme("light"), "light")
  assert.equal(savedTheme("dark"), "dark")
  assert.equal(savedTheme("unknown"), "system")
})
