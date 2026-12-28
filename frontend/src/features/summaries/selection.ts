/** The API returns unread releases newest first and accepts at most 20 per summary. */
const MAX_SUMMARIZED_RELEASES = 20

export function summaryReleaseIds(releases: readonly { id: number }[]): number[] {
  return releases.slice(0, MAX_SUMMARIZED_RELEASES).map((release) => release.id)
}
