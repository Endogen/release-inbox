import type { DeferredAction } from "../../frontend/src/features/releases/deferred-actions/queue"
import { readRequest, type Release, type Repository, type Scope } from "./client.ts"

// These reach GitHub and can't be reversed there, so they are sent once undo is over.

/** Unread entries leave the list they were in. A single version from history has no scope. */
function leaves(scope: Scope | null) {
  return scope?.view === "inbox" || scope?.view === "snoozed" ? scope.view : null
}

export function readLater(release: Release, scope: Scope | null, older: number): DeferredAction {
  return {
    id: `read-${release.id}`,
    repositoryId: release.repository.id,
    hideFrom: leaves(scope),
    ...readRequest(release.id, scope),
    message: older ? `Marked ${older + 1} as read` : "Marked as read",
    description: release.repository.full_name,
    errorMessage: "Couldn’t mark as read",
  }
}

export function unsubscribeLater(repo: Repository, scope: Scope | null): DeferredAction {
  return {
    id: `unsubscribe-${repo.id}`,
    repositoryId: repo.id,
    hideFrom: leaves(scope),
    path: `/repositories/${repo.id}/unsubscribe`,
    message: "Unsubscribed",
    description: repo.full_name,
    errorMessage: "Couldn’t unsubscribe",
  }
}
