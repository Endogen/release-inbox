import type {
  CurrentUser,
  HideRule,
  HideRulePreview,
  NotificationChannel,
  NotificationTestResult,
  Preferences,
  Readme,
  ReleaseAsset,
  ReleaseDetail,
  ReleaseListItem,
  ReleasePage,
  ReleaseRef,
  Repository,
  Summary,
  SummaryConfig,
  SyncStatus,
  View,
  ViewCounts,
} from "../../frontend/src/lib/api/types"

export type * from "../../frontend/src/lib/api/types"
export type Scope = { view: View; search: string }
export type Api = ReturnType<typeof connect>

export function serverOrigin(address: string): string {
  const value = address.trim()
  const invalid = new Error("Enter your HTTPS server address, without a path or credentials.")
  let url: URL
  try {
    url = new URL(value.includes("://") ? value : "https://" + value)
  } catch {
    throw invalid
  }
  if (url.protocol !== "https:" || url.href !== url.origin + "/" || !url.hostname) throw invalid
  return url.origin
}

export function webLink(value: string, base?: string): string | null {
  try {
    const url = new URL(value, base)
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) return null
    return url.href
  } catch {
    return null
  }
}

export function mergePages<T extends { repository: { id: number } }>(pages: { items: T[] }[]) {
  const unique = new Map<number, T>()
  for (const { items } of pages) {
    for (const row of items) {
      if (!unique.has(row.repository.id)) unique.set(row.repository.id, row)
    }
  }
  return [...unique.values()]
}

/** The server answered with an error. */
export class RequestError extends Error {
  readonly status: number

  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

export function hasStatus(error: unknown, status: number) {
  return error instanceof RequestError && error.status === status
}

const unreachable = () =>
  new Error("Couldn’t reach the server. Check your connection and server address.")
const invalidServer = () => new Error("Unexpected response. Check your Releases server address.")

async function responseData(response: Response) {
  if (response.status === 204) return
  const data = await response.json().catch(() => null)
  if (!response.ok) {
    const message =
      typeof data?.detail === "string" ? data.detail : `Request failed (${response.status}).`
    throw new RequestError(response.status, message)
  }
  if (data === null) throw invalidServer()
  return data
}

function validatePage(data: ReleasePage) {
  if (!Array.isArray(data?.items) || !Number.isInteger(data.total) || data.total < 0)
    throw invalidServer()
  data.items.forEach(validateRow)
  return data
}

function validateRow(item: ReleaseListItem) {
  if (
    !Number.isInteger(item?.id) ||
    !Number.isInteger(item.repository?.id) ||
    typeof item.repository.full_name !== "string" ||
    typeof item.tag_name !== "string"
  )
    throw invalidServer()
}

export function isSnoozed(until: string | null) {
  return until !== null && Date.parse(until) > Date.now()
}

function selectedGroup(scope: Scope | null) {
  return scope ? { view: scope.view, search: scope.search || null } : { view: null, search: null }
}

/** Marks a release as read, with the older releases its entry stands for in ``scope``. */
export function readRequest(id: number, scope: Scope | null) {
  const { view, search } = selectedGroup(scope)
  return { path: `/releases/${id}/read`, body: { include_older_in: view, search } }
}

function transport(origin: string, onExpired: () => void) {
  return async function request<T>(
    path: string,
    method = "GET",
    body?: unknown,
    signal?: AbortSignal
  ): Promise<T> {
    if (signal?.aborted) throw new Error("Request cancelled.")
    const controller = new AbortController()
    const abort = () => controller.abort()
    const timer = setTimeout(abort, path === "/summaries" ? 120000 : 25000)
    signal?.addEventListener("abort", abort)
    try {
      const response = await fetch(origin + "/api" + path, {
        method,
        credentials: "include",
        signal: controller.signal,
        headers: { Accept: "application/json", "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }).catch(() => {
        throw unreachable()
      })
      if (response.status === 401 && path !== "/auth/login") onExpired()
      return await responseData(response).catch((error) => {
        // Too slow: the answer started to arrive, but didn't end in time.
        throw controller.signal.aborted ? unreachable() : error
      })
    } finally {
      clearTimeout(timer)
      signal?.removeEventListener("abort", abort)
    }
  }
}

export function connect(address: string, onExpired: () => void) {
  const origin = serverOrigin(address)
  const request = transport(origin, onExpired)
  async function user(path: string, credentials?: { username: string; password: string }) {
    const data = await request<CurrentUser>(path, credentials ? "POST" : "GET", credentials)
    if (!data || typeof data.username !== "string") throw invalidServer()
    return data
  }

  const post = (path: string, body?: unknown) => request<void>(path, "POST", body)

  return {
    origin,
    post,
    login: (username: string, password: string) => user("/auth/login", { username, password }),
    me: () => user("/auth/me"),
    logout: () => request<void>("/auth/logout", "POST"),
    page: async ({ view, search }: Scope, offset: number, signal?: AbortSignal, limit = 50) => {
      const query = new URLSearchParams({
        view,
        q: search,
        limit: String(limit),
        offset: String(offset),
      })
      const data = await request<ReleasePage>(`/releases?${query}`, "GET", undefined, signal)
      return validatePage(data)
    },
    counts: (q: string, signal?: AbortSignal) =>
      request<ViewCounts>("/releases/counts?q=" + encodeURIComponent(q), "GET", undefined, signal),
    detail: (id: number) => request<ReleaseDetail>(`/releases/${id}`),
    assets: (id: number) => request<ReleaseAsset[]>(`/releases/${id}/assets`),
    history: (repo: number) => request<ReleaseRef[]>(`/repositories/${repo}/releases`),
    unread: (repo: number, q: string) =>
      request<ReleaseDetail[]>(`/repositories/${repo}/unread?q=${encodeURIComponent(q)}`),
    readme: (repo: number) => request<Readme>(`/repositories/${repo}/readme`),
    read: (id: number, scope: Scope | null) => {
      const { path, body } = readRequest(id, scope)
      return post(path, body)
    },
    markUnread: (id: number) => request<void>(`/releases/${id}/unread`, "POST"),
    snooze: (id: number, until: Date, scope: Scope | null) =>
      request<void>(`/releases/${id}/snooze`, "POST", {
        until: until.toISOString(),
        ...selectedGroup(scope),
      }),
    unsnooze: (id: number, includeGroup: boolean) =>
      request<void>(`/releases/${id}/snooze?include_group=${includeGroup}`, "DELETE"),
    mute: (repo: number, enabled: boolean) =>
      request<Repository>(`/repositories/${repo}/notifications`, "PUT", { enabled: !enabled }),
    preview: (repo: number, pattern: string) =>
      request<HideRulePreview>(
        `/hide-rules/preview?repository_id=${repo}&pattern=${encodeURIComponent(pattern)}`
      ),
    hide: (repo: number, pattern: string) =>
      request<HideRule>("/hide-rules", "POST", { repository_id: repo, pattern }),
    unhide: (id: number) => request<void>(`/hide-rules/${id}`, "DELETE"),
    channels: () => request<NotificationChannel[]>("/notifications/channels"),
    testNotifications: () => request<NotificationTestResult>("/notifications/test", "POST"),
    preferences: () => request<Preferences>("/preferences"),
    updatePreferences: (changes: Partial<Preferences>) =>
      request<Preferences>("/preferences", "PATCH", changes),
    sync: () => request<SyncStatus>("/sync", "POST"),
    status: () => request<SyncStatus>("/sync"),
    summaryConfig: () => request<SummaryConfig>("/summaries/config"),
    summarize: (ids: number[]) => request<Summary>("/summaries", "POST", { release_ids: ids }),
  }
}
