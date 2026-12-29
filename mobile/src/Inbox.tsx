import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type RefObject,
} from "react"
import {
  ActivityIndicator,
  Alert,
  Animated,
  type FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native"
import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type InfiniteData,
} from "@tanstack/react-query"
import {
  AlarmClock,
  BellOff,
  CircleX,
  Ellipsis,
  Inbox as InboxIcon,
  RefreshCw,
  Search,
  Settings2,
  Star,
} from "lucide-react-native"
import type { Api, ReleaseListItem, ReleasePage, Scope, View as Folder, ViewCounts } from "./client"
import { mergePages } from "./client"
import { Avatar, Chip, Failure, IconButton, styles, useColors } from "./ui"
import { Detail } from "./Detail"
import { Actions } from "./Actions"
import { Navigation, folders } from "./Navigation"
import { Settings } from "./Settings"
import { formatAge, formatDate } from "../../frontend/src/lib/time"
import { useDisplay } from "./DisplayProvider"
import { SwipeRow } from "./SwipeRow"
import { FadeIn, ScrollEdges, useScrollEdges } from "./motion"
import { UndoBar, usePendingRepositories } from "./undo"
import { UpdateBar } from "./AppUpdates"
import { OpenedRelease, useAlertMemory } from "./Alerts"
import { refreshFeedback } from "./haptics"

interface EntryProps {
  item: ReleaseListItem
  scope: Scope
  /** Its age or date. */
  time: string
  open: (item: ReleaseListItem) => void
  more: (item: ReleaseListItem) => void
}

/** Only renders again when something in it changes, as the list does so on every refresh. */
const Entry = memo(function Entry(props: EntryProps) {
  return (
    <SwipeRow scope={props.scope} item={props.item}>
      <Row {...props} />
    </SwipeRow>
  )
})

function Row({ item, open, more, scope, time }: EntryProps) {
  const c = useColors()
  const { settings } = useDisplay()
  const { repository: repo } = item
  return (
    <View
      style={[
        styles.row,
        {
          paddingLeft: 16,
          paddingRight: 4,
          gap: 0,
          borderBottomWidth: StyleSheet.hairlineWidth,
          borderColor: c.border,
        },
      ]}
    >
      <Pressable
        accessibilityRole="button"
        onPress={() => open(item)}
        onLongPress={() => more(item)}
        style={({ pressed }) => [
          styles.row,
          {
            paddingVertical: settings.compactList ? 8 : 17,
            flex: 1,
            alignItems: "flex-start",
            gap: 13,
            opacity: pressed ? 0.6 : 1,
          },
        ]}
      >
        <Avatar repo={repo} size={settings.compactList ? 32 : 42} />
        <View style={{ gap: settings.compactList ? 2 : 5, flex: 1 }}>
          <View style={[styles.row, { gap: 5 }]}>
            <Text style={[styles.title, { flexShrink: 1, color: c.ink }]} numberOfLines={1}>
              {repo.full_name}
            </Text>
            {repo.notifications_muted_at && <BellOff color={c.muted} size={14} />}
          </View>
          <Text
            numberOfLines={settings.compactList ? 1 : 2}
            style={{ fontSize: 15, color: c.ink, lineHeight: 20 }}
          >
            {item.name || item.tag_name}
          </Text>
          <Metadata item={item} view={scope.view} time={time} />
        </View>
      </Pressable>
      <IconButton
        label={`Actions for ${repo.full_name}`}
        icon={Ellipsis}
        onPress={() => more(item)}
      />
    </View>
  )
}

function useSync(api: Api) {
  const cache = useQueryClient()
  const [polling, setPolling] = useState(false)
  const sync = useMutation({
    mutationFn: api.sync,
    onSuccess: (status) => {
      if (status.rate_limited_until)
        Alert.alert(
          "GitHub rate limit",
          `Sync will resume after ${new Date(status.rate_limited_until).toLocaleString()}.`
        )
      else setPolling(true)
    },
    onError: (error) => Alert.alert("Couldn’t sync", error.message),
  })
  const status = useQuery({
    queryKey: ["sync"],
    queryFn: api.status,
    enabled: polling,
    refetchInterval: 1500,
    staleTime: 0,
  })
  useEffect(() => {
    if (!polling || status.isFetching) return
    if (!status.error && status.data?.in_progress !== false) return
    setPolling(false)
    reportSyncError(status.error, status.data?.last_error)
    void cache.invalidateQueries({ queryKey: ["releases"] })
  }, [cache, polling, status.data, status.error, status.isFetching])
  const refresh = () => {
    refreshFeedback()
    sync.mutate()
  }
  return { refresh, busy: polling || sync.isPending }
}

function Entries({
  api,
  scope,
  list,
}: {
  api: Api
  scope: Scope
  list: RefObject<FlatList<ReleaseListItem> | null>
}) {
  const c = useColors()
  const [opened, setOpened] = useState<ReleaseListItem>()
  const [menu, setMenu] = useState<ReleaseListItem>()
  const { query, refreshing, refresh, loadMore, retry } = useEntries(api, scope)
  const { settings } = useDisplay()
  const { edges, listProps } = useScrollEdges()
  const pending = usePendingRepositories(scope.view)
  useAlertMemory(api, scope, query.data)
  const items = useMemo(
    () => mergePages(query.data?.pages ?? []).filter((item) => !pending.has(item.repository.id)),
    [query.data, pending]
  )
  const failure = query.error ? (
    <View style={{ paddingHorizontal: 18 }}>
      <Failure error={query.error} retry={retry} />
    </View>
  ) : null
  return (
    <>
      <FadeIn key={query.data ? "ready" : "waiting"} style={{ flex: 1 }}>
        <ScrollEdges edges={edges} color={c.card} surrounding={c.bg}>
          <Animated.FlatList
            {...listProps}
            ref={list}
            data={items}
            keyExtractor={(row) => String(row.repository.id)}
            keyboardDismissMode="on-drag"
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{
              flexGrow: 1,
              backgroundColor: c.card,
              // Compact rows are too close to the edges to stay clear of the blend there.
              paddingVertical: settings.compactList ? 8 : 0,
            }}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                tintColor={c.accent}
                onRefresh={() => {
                  refreshFeedback()
                  void refresh()
                }}
              />
            }
            renderItem={({ item }) => (
              <Entry
                item={item}
                scope={scope}
                time={releaseTime(item, scope.view, settings.dates)}
                open={setOpened}
                more={setMenu}
              />
            )}
            onEndReachedThreshold={0.4}
            onEndReached={loadMore}
            ListHeaderComponent={query.isFetchNextPageError ? null : failure}
            ListEmptyComponent={
              <Empty scope={scope} status={query.hasNextPage ? "pending" : query.status} />
            }
            ListFooterComponent={
              query.isFetchingNextPage ? (
                <ActivityIndicator color={c.accent} style={{ padding: 20 }} />
              ) : query.isFetchNextPageError ? (
                failure
              ) : null
            }
          />
        </ScrollEdges>
      </FadeIn>
      {opened && (
        <Detail api={api} entry={opened} scope={scope} close={() => setOpened(undefined)} />
      )}
      {menu && (
        <Actions
          api={api}
          release={menu}
          scope={scope}
          older={menu.older_count}
          close={() => setMenu(undefined)}
          onMove={() => setMenu(undefined)}
        />
      )}
    </>
  )
}

export function Inbox({ api, username, exit }: { api: Api; username: string; exit: () => void }) {
  const c = useColors()
  const list = useRef<FlatList<ReleaseListItem>>(null)
  const [view, setView] = useState<Folder>("inbox")
  const [text, setText] = useState("")
  const [search, setSearch] = useState("")
  const [settings, setSettings] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setSearch(text.trim()), 250)
    return () => clearTimeout(timer)
  }, [text])
  const counts = useQuery({
    queryKey: ["releases", "counts", search],
    queryFn: ({ signal }) => api.counts(search, signal),
    refetchInterval: 60000,
  })
  // A new object on every render would interrupt a swipe.
  const scope = useMemo(() => ({ view, search }), [view, search])
  const viewCounts = useViewCounts(counts.data, scope)
  const sync = useSync(api)
  // Counts the openings from a notification, which close what is open in the list.
  const [visit, setVisit] = useState(0)
  const showInbox = useCallback(() => {
    setSettings(false)
    setView("inbox")
    setText("")
    setSearch("")
    setVisit((count) => count + 1)
  }, [])
  const title = folders.find((folder) => folder.id === view)?.title
  return (
    <>
      <View style={[styles.page, settings && { display: "none" }]}>
        <View style={[styles.bar, { paddingLeft: 18, paddingTop: 10 }]}>
          <Text style={[styles.heading, { color: c.ink, fontSize: 32 }]}>{title}</Text>
          {viewCounts && <Chip text={String(viewCounts[view])} />}
          <View style={{ flex: 1 }} />
          <IconButton
            icon={RefreshCw}
            label="Sync with GitHub"
            busy={sync.busy}
            onPress={sync.refresh}
          />
          <IconButton icon={Settings2} label="Settings" onPress={() => setSettings(true)} />
        </View>
        <View
          style={[
            styles.row,
            {
              backgroundColor: c.fill,
              marginHorizontal: 16,
              marginTop: 6,
              marginBottom: 15,
              borderRadius: 13,
              minHeight: 44,
              paddingLeft: 14,
            },
          ]}
        >
          <Search size={19} color={c.muted} />
          <TextInput
            style={{ flex: 1, fontSize: 16, color: c.ink, paddingVertical: 10 }}
            placeholderTextColor={c.muted}
            value={text}
            onChangeText={setText}
            maxLength={200}
            placeholder="Search releases"
            accessibilityLabel="Search releases"
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="search"
            onSubmitEditing={() => setSearch(text.trim())}
          />
          {text.length > 0 && (
            <IconButton icon={CircleX} label="Clear search" onPress={() => setText("")} />
          )}
        </View>
        <View style={{ flex: 1 }}>
          <Entries list={list} key={`${visit}:${view}:${search}`} scope={scope} api={api} />
          <UpdateBar />
          <UndoBar />
        </View>
        <Navigation
          view={view}
          counts={viewCounts}
          select={(next) => {
            if (next === view) list.current?.scrollToOffset({ offset: 0 })
            else setView(next)
          }}
        />
      </View>
      {settings && (
        <Settings api={api} username={username} exit={exit} close={() => setSettings(false)} />
      )}
      <OpenedRelease api={api} showInbox={showInbox} />
    </>
  )
}

function Metadata({ item, view, time }: { item: ReleaseListItem; view: Folder; time: string }) {
  const c = useColors()
  const { settings } = useDisplay()
  const { repository: repo } = item
  const snoozed = view === "snoozed" && item.snoozed_until
  return (
    <View style={styles.wrap}>
      {snoozed && <AlarmClock size={13} color={c.accent} />}
      <Text style={[styles.caption, { color: snoozed ? c.accent : c.muted }]}>{time}</Text>
      {settings.stars && repo.stargazers_count !== null && (
        <View style={[styles.row, { gap: 3 }]}>
          <Star color={c.muted} size={13} />
          <Text style={[styles.caption, { color: c.muted }]}>
            {repo.stargazers_count.toLocaleString()}
          </Text>
        </View>
      )}
      {item.older_count > 0 && (
        <Text style={{ color: c.accent, fontSize: 13, fontWeight: "600" }}>
          +{item.older_count} older
        </Text>
      )}
      {item.breaking && <Chip warn text="Breaking" />}
      {item.prerelease && <Chip text="Pre-release" />}
    </View>
  )
}

function Empty({ scope, status }: { scope: Scope; status: "pending" | "error" | "success" }) {
  const c = useColors()
  if (status === "pending") return <ActivityIndicator style={styles.centered} color={c.accent} />
  if (status === "error") return null
  const empty = scope.search
    ? "No matching releases"
    : scope.view === "inbox"
      ? "You’re all caught up"
      : `No ${scope.view} releases`
  return (
    <View style={styles.centered}>
      <View style={{ padding: 18, borderRadius: 24, backgroundColor: c.tint }}>
        {scope.search ? (
          <Search size={30} color={c.accent} />
        ) : (
          <InboxIcon size={30} color={c.accent} />
        )}
      </View>
      <Text style={[styles.title, { color: c.ink }]}>{empty}</Text>
      <Text style={{ color: c.muted, textAlign: "center" }}>
        {scope.search ? "Try another repository, tag or keyword." : "Pull down to refresh."}
      </Text>
    </View>
  )
}

function useEntries(api: Api, scope: Scope) {
  const query = useInfiniteQuery({
    queryKey: ["releases", "list", scope],
    queryFn: ({ pageParam, signal }) => api.page(scope, pageParam, signal),
    initialPageParam: 0,
    getNextPageParam: (last, _pages, offset) => {
      const next = offset + last.items.length
      return last.items.length && next < last.total ? next : undefined
    },
    refetchInterval: 60000,
  })
  const cache = useQueryClient()
  const [refreshing, setRefreshing] = useState(false)
  const refresh = async () => {
    setRefreshing(true)
    try {
      await cache.invalidateQueries({ queryKey: ["releases"] })
    } finally {
      setRefreshing(false)
    }
  }
  // The list reports its end only once, so this waits for a refresh that is under way.
  const [atEnd, setAtEnd] = useState(false)
  const { hasNextPage, isFetching, isFetchNextPageError, fetchNextPage } = query
  useEffect(() => {
    if (!atEnd || isFetching) return
    setAtEnd(false)
    if (hasNextPage && !isFetchNextPageError) void fetchNextPage()
  }, [atEnd, fetchNextPage, hasNextPage, isFetchNextPageError, isFetching])
  const loadMore = () => setAtEnd(true)
  const retry = () => (query.isFetchNextPageError ? query.fetchNextPage() : refresh())
  return { query, refreshing, refresh, loadMore, retry }
}

/** Leaves out entries that wait for undo, like the list does. */
function useViewCounts(counts: ViewCounts | undefined, scope: Scope) {
  const cache = useQueryClient()
  const pending = usePendingRepositories(scope.view)
  // The list can load after the counts, for example when the search changes.
  const list = useSyncExternalStore(
    (listener) => cache.getQueryCache().subscribe(listener),
    () => cache.getQueryData<InfiniteData<ReleasePage>>(["releases", "list", scope])
  )
  if (!counts || !pending.size) return counts
  const waiting = mergePages(list?.pages ?? []).filter((item) => pending.has(item.repository.id))
  return { ...counts, [scope.view]: Math.max(0, counts[scope.view] - waiting.length) }
}

function reportSyncError(error: Error | null, lastError: string | null | undefined) {
  const message = error?.message || lastError
  if (message) Alert.alert("Couldn’t sync", message)
}

function releaseTime(
  { published_at: published, snoozed_until: snoozed }: ReleaseListItem,
  view: Folder,
  dates: "relative" | "absolute"
) {
  if (view !== "snoozed" || !snoozed)
    return (dates === "relative" ? formatAge : formatDate)(published, Date.now())
  return new Date(snoozed).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  })
}
