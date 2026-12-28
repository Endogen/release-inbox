import { cn } from "cn"
import { ArrowLeftIcon } from "lucide-react"
import { lazy, Suspense, useRef, useState } from "react"
import { useDefaultLayout } from "react-resizable-panels"

import { ErrorBoundary } from "@/components/error-boundary"
import { ErrorState } from "@/components/error-state"
import { Button } from "@/components/ui/button"
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from "@/components/ui/resizable"
import { AppHeader } from "@/features/shell/app-header"
import { usePreferences } from "@/features/preferences/api"
import { SyncBanner } from "@/features/sync/sync-banner"
import { useAppBadge } from "@/hooks/use-app-badge"
import { useHasOpened } from "@/hooks/use-has-opened"
import { useMediaQuery } from "@/hooks/use-media-query"
import { useStableCallback } from "@/hooks/use-stable-callback"
import type { Release, ReleaseListItem as ReleaseListItemData } from "@/lib/api/types"
import { MEDIA } from "@/lib/breakpoints"
import { useDisplaySettings } from "@/lib/display-settings"

import { useRelease, useViewCounts } from "./api"
import { ReleaseDetail } from "./components/release-detail"
import { ReleaseList } from "./components/release-list"
import { SearchBox } from "./components/search-box"
import { ViewTabs } from "./components/view-tabs"
import { DetailSkeleton, MissingRelease, NoSelection, PaneError } from "./inbox-states"
import { useContentTab } from "./use-content-tab"
import { useInboxEntries } from "./use-inbox-entries"
import { useInboxHotkeys } from "./use-inbox-hotkeys"
import { useInboxRoute } from "./use-inbox-route"
import { useMoveOnFromRepository } from "./use-move-on-from-repository"
import { useReleaseActions } from "./use-release-actions"

const PANEL_IDS = ["list", "detail"]

// Dialogs load the first time they open.
const HideRuleDialog = lazy(() =>
  import("@/features/hide-rules/hide-rule-dialog").then((module) => ({
    default: module.HideRuleDialog,
  }))
)
const SettingsSheet = lazy(() =>
  import("@/features/settings/settings-sheet").then((module) => ({
    default: module.SettingsSheet,
  }))
)
const ShortcutsDialog = lazy(() =>
  import("./components/shortcuts-dialog").then((module) => ({
    default: module.ShortcutsDialog,
  }))
)

export function InboxPage({ username }: { username: string }) {
  const route = useInboxRoute()
  const { view } = route
  const isDesktop = useMediaQuery(MEDIA.lg)
  const layout = useDefaultLayout({ id: "inbox-layout", panelIds: PANEL_IDS })

  const display = useDisplaySettings()
  const preferences = usePreferences().data
  const [hideTarget, setHideTarget] = useState<Release | null>(null)
  /** The release whose snooze menu is open; it closes when the selection changes. */
  const [snoozeMenuFor, setSnoozeMenuFor] = useState<number | null>(null)
  const [shortcutsOpen, setShortcutsOpen] = useState(false)
  const searchRef = useRef<HTMLInputElement>(null)
  const hideDialogUsed = useHasOpened(hideTarget !== null)
  const settingsUsed = useHasOpened(route.settingsOpen)
  const shortcutsUsed = useHasOpened(shortcutsOpen)

  const { list, loaded, items, viewCounts } = useInboxEntries(view, route.search)
  const detail = useRelease(route.releaseId)
  // The installed app's icon shows the inbox entries, whatever the search.
  const inboxCount = useViewCounts("").data?.inbox
  useAppBadge(preferences === undefined ? undefined : preferences.app_badge ? inboxCount : 0)

  // While another version loads, the previous one stays visible (placeholder data).
  const current = detail.data?.id === route.releaseId ? detail.data : undefined
  const listItem = items.find((item) => item.id === route.releaseId)
  const selected: Release | undefined =
    current ?? listItem ?? (detail.isPlaceholderData ? detail.data : undefined)
  const entry = selected && loaded.get(selected.repository.id)
  const selectedIndex = selected
    ? items.findIndex((item) => item.repository.id === selected.repository.id)
    : -1
  /** "What's new" lists the unread releases an inbox entry stands for. */
  const whatsNewCount =
    view === "inbox" && entry && entry.older_count > 0 ? entry.older_count + 1 : 0
  const contentTab = useContentTab(selected?.repository.id, whatsNewCount)

  /** On phones, opening a release from the list adds a history entry that back returns from. */
  function openReleaseById(id: number) {
    route.selectRelease(id, { push: !isDesktop && route.releaseId === null })
  }

  const actions = useReleaseActions({
    view,
    search: route.search,
    entryOf: (repositoryId) => loaded.get(repositoryId),
    onLeave: (release) => {
      if (selected?.repository.id !== release.repository.id) return
      // The action took care of the release; leaving it isn't moving on from it. (``skipMoveOn``
      // is declared below; actions only run after rendering.)
      skipMoveOn()
      if (!isDesktop) {
        route.closeRelease()
        return
      }
      const next = items[selectedIndex + 1] ?? items[selectedIndex - 1]
      route.selectRelease(next?.id ?? null)
    },
  })

  // A list row can be selected before the notes load, or even if they fail to load.
  const skipMoveOn = useMoveOnFromRepository(detail.data, {
    entry,
    enabled: preferences?.mark_read_after_viewing ?? false,
    onMoveOn: actions.markViewed,
  })

  const openRelease = useStableCallback((release: ReleaseListItemData) =>
    openReleaseById(release.id)
  )
  const markReadFromList = useStableCallback(actions.markRead)
  const unsubscribeFromList = useStableCallback(actions.unsubscribe)
  const copyLinkFromList = useStableCallback(actions.copyLink)
  // Rows offer the quick actions where entries are unread.
  const rowActions = view === "inbox" || view === "snoozed"

  function moveSelection(delta: 1 | -1) {
    if (items.length === 0) return
    const index =
      selectedIndex === -1 ? 0 : Math.min(items.length - 1, Math.max(0, selectedIndex + delta))
    const next = items[index]
    if (next) openReleaseById(next.id)
  }

  useInboxHotkeys({
    selected,
    actions,
    onMove: moveSelection,
    onSnooze: (release) => setSnoozeMenuFor(release.id),
    onHide: setHideTarget,
    onNextTab: contentTab.cycle,
    onView: route.setView,
    onSearch: () => searchRef.current?.focus(),
    onHelp: () => setShortcutsOpen(true),
    onClose: route.closeRelease,
  })

  const listPane = (
    <section aria-label="Releases" className="flex h-full min-h-0 flex-col">
      <div className="flex flex-col gap-3 border-b p-3">
        <ViewTabs view={view} counts={viewCounts} search={route.search} />
        <SyncBanner />
      </div>
      <ErrorBoundary key={view} fallback={(reset) => <PaneError onRetry={reset} />}>
        {list.isError && !list.data ? (
          <ErrorState
            className="flex-1"
            title="Couldn't load releases"
            description="The server didn't respond. Try again in a moment."
            onAction={() => void list.refetch()}
          />
        ) : (
          <ReleaseList
            view={view}
            search={route.search}
            items={items}
            selectedRepositoryId={selected?.repository.id}
            isLoading={list.isPending}
            hasNextPage={list.hasNextPage}
            isFetchingNextPage={list.isFetchingNextPage}
            onLoadMore={list.fetchNextPage}
            onSelect={openRelease}
            onMarkRead={rowActions ? markReadFromList : undefined}
            onUnsubscribe={rowActions ? unsubscribeFromList : undefined}
            onCopyLink={copyLinkFromList}
          />
        )}
      </ErrorBoundary>
    </section>
  )

  // List entries have no notes: they must not mask a failed detail request. Keep usable
  // cached details visible when only a background refresh failed.
  const detailContent =
    route.releaseId !== null && detail.isError && !current ? (
      <div className="flex h-full min-h-0 flex-col">
        {!isDesktop && (
          <div className="px-6 pt-5">
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Back to list"
              onClick={route.closeRelease}
            >
              <ArrowLeftIcon />
            </Button>
          </div>
        )}
        <MissingRelease error={detail.error} onRetry={() => void detail.refetch()} />
      </div>
    ) : selected ? (
      <ReleaseDetail
        release={selected}
        body={selected.id === current?.id ? current.body : undefined}
        whatsNewCount={whatsNewCount}
        search={route.search}
        contentTab={contentTab.tab}
        onContentTabChange={contentTab.choose}
        onSelectRelease={(id) => route.selectRelease(id)}
        onBack={isDesktop ? undefined : route.closeRelease}
        focusOnOpen={!isDesktop}
        showStars={!isDesktop && display.stars}
        hidden={
          current && preferences
            ? {
                rules: current.hide_rules,
                asPrerelease: current.prerelease && preferences.prereleases === "hide",
              }
            : undefined
        }
        onOpenSettings={route.openSettings}
        snoozeMenuOpen={snoozeMenuFor === selected.id}
        onSnoozeMenuOpenChange={(open) => setSnoozeMenuFor(open ? selected.id : null)}
        pending={{
          markRead: actions.isPending.markRead(selected),
          unsubscribe: actions.isPending.unsubscribe(selected.repository),
        }}
        actions={{
          onToggleNotifications: () => actions.toggleNotifications(selected),
          onMarkRead: () => actions.markRead(selected),
          onMarkUnread: () => actions.markUnread(selected),
          onHide: () => setHideTarget(selected),
          onUnsubscribe: () => actions.unsubscribe(selected),
          onSnooze: (until) => actions.snooze(selected, until),
          onUnsnooze: () => actions.unsnooze(selected),
          onCopyLink: actions.copyLink,
        }}
      />
    ) : route.releaseId !== null && detail.isPending ? (
      <DetailSkeleton />
    ) : (
      <NoSelection />
    )
  const detailPane = (
    // A failure resets with the next repository; switching versions keeps the pane mounted.
    <ErrorBoundary
      key={selected?.repository.id ?? route.releaseId}
      fallback={(reset) => <PaneError onRetry={reset} />}
    >
      {detailContent}
    </ErrorBoundary>
  )

  const showDetailOnMobile = route.releaseId !== null

  return (
    <div className="flex h-dvh flex-col">
      <AppHeader
        username={username}
        onOpenSettings={route.openSettings}
        onOpenShortcuts={() => setShortcutsOpen(true)}
        search={<SearchBox ref={searchRef} value={route.search} onCommit={route.setSearch} />}
      />
      <main className="min-h-0 flex-1">
        {isDesktop ? (
          <ResizablePanelGroup
            orientation="horizontal"
            defaultLayout={layout.defaultLayout}
            onLayoutChanged={layout.onLayoutChanged}
          >
            <ResizablePanel id="list" defaultSize="38%" minSize={340} maxSize="55%">
              {listPane}
            </ResizablePanel>
            <ResizableHandle />
            <ResizablePanel id="detail" minSize={420}>
              {detailPane}
            </ResizablePanel>
          </ResizablePanelGroup>
        ) : (
          <>
            {/* The list stays mounted under the detail, so going back keeps its scroll. */}
            <div className={cn("h-full", showDetailOnMobile && "hidden")}>{listPane}</div>
            {showDetailOnMobile && detailPane}
          </>
        )}
      </main>

      <Suspense>
        {hideDialogUsed && (
          <HideRuleDialog
            release={hideTarget}
            onOpenChange={(open) => !open && setHideTarget(null)}
          />
        )}
        {settingsUsed && (
          <SettingsSheet
            open={route.settingsOpen}
            onOpenChange={(open) => !open && route.closeSettings()}
          />
        )}
        {shortcutsUsed && <ShortcutsDialog open={shortcutsOpen} onOpenChange={setShortcutsOpen} />}
      </Suspense>
    </div>
  )
}
