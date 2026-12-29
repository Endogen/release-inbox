import test from "node:test"
import assert from "node:assert/strict"
import { checkForUpdate, findUpdate, parseUpdateSettings, updateId } from "../src/updates.ts"

const installed = { version: "0.8.2", build: 4 }
const page = "https://github.com/Endogen/release-inbox/releases/"

function release(version: string, label: string | null = null, change = {}) {
  const name = `Releases_${version}_android_arm64.apk`
  return {
    tag_name: `v${version}`,
    html_url: `${page}tag/v${version}`,
    draft: false,
    prerelease: false,
    assets: [
      { name: "web.zip", label: null, browser_download_url: `${page}download/web.zip` },
      { name, label, browser_download_url: `${page}download/v${version}/${name}` },
    ],
    ...change,
  }
}

test("the newest version wins, whatever the order of the releases", () => {
  const update = findUpdate([release("0.9.1"), release("0.10.0"), release("0.8.2")], installed)
  assert.deepEqual(update, {
    version: "0.10.0",
    build: null,
    download: `${page}download/v0.10.0/Releases_0.10.0_android_arm64.apk`,
    notes: `${page}tag/v0.10.0`,
  })
})

test("a newer build of the installed version is an update", () => {
  const update = findUpdate([release("0.8.2", "Android app (build 5)")], installed)
  assert.equal(update?.build, 5)
  assert.equal(update && updateId(update), "0.8.2+5")
  assert.equal(findUpdate([release("0.8.2", "Android app (build 4)")], installed), null)
  assert.equal(findUpdate([release("0.8.2")], installed), null)
})

test("older versions are no update, even with a higher build", () => {
  assert.equal(findUpdate([release("0.8.1", "Android app (build 9)")], installed), null)
  assert.equal(findUpdate([], installed), null)
})

test("releases without a public Android app from this project are skipped", () => {
  const foreign = release("0.9.0")
  foreign.assets[1].browser_download_url = "https://example.org/app.apk"
  const releases = [
    foreign,
    release("0.9.0", null, { assets: [] }),
    release("0.9.0", null, { prerelease: true }),
    release("0.9.0", null, { draft: true }),
    release("0.9.0", null, { tag_name: "nightly" }),
  ]
  assert.equal(findUpdate(releases, installed), null)
  assert.equal(findUpdate([...releases, release("0.8.3")], installed)?.version, "0.8.3")
})

test("checks at startup unless turned off", () => {
  const defaults = { checkAtStartup: true, dismissed: null }
  for (const stored of [null, "", "{", "null", "3", '{"dismissed":7}'])
    assert.deepEqual(parseUpdateSettings(stored), defaults)
  const saved = { checkAtStartup: false, dismissed: "0.9.0+" }
  assert.deepEqual(parseUpdateSettings(JSON.stringify(saved)), saved)
})

test("a check sends no cookies and explains failures", async (t) => {
  const answer = t.mock.method(globalThis, "fetch", async () => Response.json([release("0.9.0")]))
  assert.equal((await checkForUpdate(installed))?.version, "0.9.0")
  assert.equal((answer.mock.calls[0].arguments[1] as RequestInit).credentials, "omit")
  const failures: [() => Promise<Response>, RegExp][] = [
    [async () => new Response(null, { status: 403 }), /request limit/],
    [async () => new Response("<html>"), /didn’t return/],
    [async () => new Response(null, { status: 500 }), /didn’t return/],
    [async () => Promise.reject(new TypeError("Network request failed")), /Couldn’t reach GitHub/],
  ]
  for (const [respond, message] of failures) {
    answer.mock.mockImplementation(respond)
    await assert.rejects(checkForUpdate(installed), message)
  }
})
