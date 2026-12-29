const releasesUrl = "https://api.github.com/repos/Endogen/release-inbox/releases?per_page=10"
const downloads = "https://github.com/Endogen/release-inbox/releases/"

export interface AppVersion {
  version: string
  /** Android's version code. A release can get a newer build without a new version. */
  build: number
}

export interface AppUpdate {
  version: string
  /** Null if the release doesn't name it. */
  build: number | null
  download: string
  notes: string
}

export interface UpdateSettings {
  checkAtStartup: boolean
  /** The update whose notice was closed. */
  dismissed: string | null
}

export function parseUpdateSettings(stored: string | null): UpdateSettings {
  let saved: Partial<Record<keyof UpdateSettings, unknown>> | null = null
  try {
    saved = JSON.parse(stored ?? "null")
  } catch {
    // Invalid settings get their defaults.
  }
  return {
    checkAtStartup: saved?.checkAtStartup !== false,
    dismissed: typeof saved?.dismissed === "string" ? saved.dismissed : null,
  }
}

export const updateId = ({ version, build }: AppUpdate) => `${version}+${build ?? ""}`

function versionParts(tag: unknown) {
  const match = typeof tag === "string" && /^v?(\d+)\.(\d+)\.(\d+)$/.exec(tag)
  return match ? match.slice(1).map(Number) : null
}

function compareVersions(left: string, right: string) {
  const [a, b] = [versionParts(left) ?? [], versionParts(right) ?? []]
  const index = a.findIndex((part, position) => part !== b[position])
  return index < 0 ? 0 : a[index] - (b[index] ?? 0)
}

interface GitHubRelease {
  tag_name: string
  html_url: string
  draft: boolean
  prerelease: boolean
  assets: { name: string; label: string | null; browser_download_url: string }[]
}

function androidUpdate(release: GitHubRelease): AppUpdate | null {
  if (release.draft || release.prerelease || !versionParts(release.tag_name)) return null
  const apk = release.assets.find(({ name }) => name.endsWith(".apk"))
  if (!apk?.browser_download_url.startsWith(downloads)) return null
  const build = /\bbuild (\d+)\b/i.exec(apk.label ?? "")
  return {
    version: release.tag_name.replace(/^v/, ""),
    build: build && Number(build[1]),
    download: apk.browser_download_url,
    notes: release.html_url,
  }
}

/** The newest release with an Android app, if it is newer than the installed one. */
export function findUpdate(releases: GitHubRelease[], installed: AppVersion): AppUpdate | null {
  const [newest] = releases
    .map(androidUpdate)
    .filter((update) => update !== null)
    .sort((a, b) => compareVersions(b.version, a.version))
  if (!newest) return null
  const difference = compareVersions(newest.version, installed.version)
  const newer = difference || (newest.build ?? installed.build) - installed.build
  return newer > 0 ? newest : null
}

export async function checkForUpdate(installed: AppVersion, signal?: AbortSignal) {
  const controller = new AbortController()
  const abort = () => controller.abort()
  const timer = setTimeout(abort, 15000)
  signal?.addEventListener("abort", abort)
  try {
    const response = await fetch(releasesUrl, {
      credentials: "omit",
      signal: controller.signal,
      headers: { Accept: "application/vnd.github+json" },
    }).catch(() => {
      throw new Error("Couldn’t reach GitHub. Check your connection.")
    })
    if (response.status === 403 || response.status === 429)
      throw new Error("GitHub’s request limit is reached. Try again in an hour.")
    const releases = response.ok ? await response.json().catch(() => null) : null
    if (!Array.isArray(releases))
      throw new Error("GitHub didn’t return the releases. Try again later.")
    return findUpdate(releases, installed)
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener("abort", abort)
  }
}
