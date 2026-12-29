import { useState } from "react"
import { ActivityIndicator, Pressable, ScrollView, Text, View } from "react-native"
import { useMutation, useQuery } from "@tanstack/react-query"
import {
  ArrowLeft,
  CheckCheck,
  ChevronDown,
  CircleDot,
  Download,
  Ellipsis,
  ExternalLink,
  Sparkles,
  Tag,
} from "lucide-react-native"
import { summaryReleaseIds } from "../../frontend/src/features/summaries/selection"
import { formatFileSize } from "../../frontend/src/lib/file-size"
import { hasStatus, isSnoozed } from "./client"
import type { Api, ReleaseAsset, ReleaseDetail, ReleaseListItem, Scope } from "./client"
import { Actions, useAction } from "./Actions"
import { readLater } from "./deferred"
import { useDisplay } from "./DisplayProvider"
import { openingTab } from "./display"
import { FadeIn, SoftScrollView } from "./motion"
import { Notes } from "./Notes"
import { UndoBar, useUndo } from "./undo"
import {
  Screen,
  Avatar,
  Button,
  Chip,
  Failure,
  Group,
  IconButton,
  openLink,
  Option,
  Sheet,
  styles,
  useColors,
} from "./ui"

interface Props {
  api: Api
  entry: ReleaseListItem
  scope: Scope
  close: () => void
}

type Tab = "Notes" | "What’s new" | "Files" | "README"

export function Detail({ api, entry, scope, close }: Props) {
  const c = useColors()
  const { id, setId, detail, action, group, older, back } = useDetail({ api, entry, scope, close })
  const repo = entry.repository
  const release = detail.data
  const [sheet, setSheet] = useState<"actions" | "versions">()
  const { settings } = useDisplay()
  const { queue } = useUndo()
  const combined = scope.view === "inbox" && entry.older_count > 0
  const [tab, setTab] = useState<Tab>(() => openingTab(settings.openOn, combined))
  return (
    <Screen close={back} background={c.bg}>
      <View style={styles.page}>
        <View style={styles.bar}>
          <IconButton icon={ArrowLeft} label="Back to list" onPress={back} />
          <Avatar repo={repo} size={30} />
          <Text
            style={{ flex: 1, fontSize: 16, fontWeight: "600", color: c.ink }}
            numberOfLines={1}
          >
            {repo.full_name}
          </Text>
          {release && (
            <IconButton
              icon={Ellipsis}
              label="Release actions"
              onPress={() => setSheet("actions")}
            />
          )}
        </View>
        {!release && (
          <SoftScrollView
            color={c.card}
            surrounding={c.bg}
            contentContainerStyle={{ flexGrow: 1, padding: 18 }}
          >
            {detail.isPending && <ActivityIndicator style={styles.centered} color={c.accent} />}
            {detail.error && <Failure error={detail.error} retry={() => detail.refetch()} />}
          </SoftScrollView>
        )}
        {release && (
          <>
            <View style={{ flex: 1 }}>
              <SoftScrollView
                key={id + tab}
                color={c.card}
                surrounding={c.bg}
                contentContainerStyle={{ paddingHorizontal: 20, paddingVertical: 12, gap: 16 }}
              >
                {detail.error && <Failure error={detail.error} retry={() => detail.refetch()} />}
                <Header release={release} versions={() => setSheet("versions")} />
                <Tabs tab={tab} setTab={setTab} combined={combined} />
                <Content api={api} release={release} tab={tab} search={scope.search} />
              </SoftScrollView>
              <UndoBar />
            </View>
            <Footer
              release={release}
              older={older}
              busy={action.isPending}
              toggle={() => {
                if (release.read_at) {
                  action.mutate(() => api.markUnread(id), { onSuccess: close })
                  return
                }
                queue.schedule(readLater(release, group, older))
                close()
              }}
            />
            {sheet === "actions" && (
              <Actions
                api={api}
                release={release}
                scope={group}
                older={older}
                close={() => setSheet(undefined)}
                onMove={close}
              />
            )}
          </>
        )}
        {sheet === "versions" && (
          <Versions
            api={api}
            repo={repo.id}
            id={id}
            close={() => setSheet(undefined)}
            select={(next) => {
              setSheet(undefined)
              setTab("Notes")
              setId(next)
            }}
          />
        )}
      </View>
    </Screen>
  )
}

function Header({ release: r, versions }: { release: ReleaseDetail; versions: () => void }) {
  const c = useColors()
  return (
    <View style={{ gap: 10 }}>
      <Text selectable style={[styles.heading, { color: c.ink }]}>
        {r.name || r.tag_name}
      </Text>
      <View style={styles.wrap}>
        <Pressable
          onPress={versions}
          accessibilityRole="button"
          accessibilityLabel="Switch release version"
          hitSlop={6}
          style={[
            styles.row,
            {
              gap: 5,
              backgroundColor: c.fill,
              paddingHorizontal: 10,
              paddingVertical: 7,
              borderRadius: 9,
              maxWidth: "100%",
            },
          ]}
        >
          <Tag color={c.muted} size={14} />
          <Text numberOfLines={1} style={{ color: c.ink, fontWeight: "600", flexShrink: 1 }}>
            {r.tag_name}
          </Text>
          <ChevronDown size={16} color={c.muted} />
        </Pressable>
        {r.prerelease && <Chip text="Pre-release" />}
        {r.breaking && <Chip text="Breaking" warn />}
        {r.is_hidden && <Chip text="Hidden" />}
      </View>
      <Text style={{ color: c.muted, fontSize: 14 }}>
        {new Date(r.published_at).toLocaleDateString(undefined, { dateStyle: "medium" })}
        {r.author_login ? "  ·  @" + r.author_login : ""}
      </Text>
    </View>
  )
}

function Versions({
  api,
  repo,
  id,
  close,
  select,
}: {
  api: Api
  repo: number
  id: number
  close: () => void
  select: (id: number) => void
}) {
  const c = useColors()
  const history = useQuery({
    queryKey: ["releases", "history", repo],
    queryFn: () => api.history(repo),
  })
  return (
    <Sheet title="Release history" close={close}>
      {history.isPending && <ActivityIndicator color={c.accent} />}
      {history.error && <Failure error={history.error} retry={() => history.refetch()} />}
      {history.data?.map((row) => (
        <Option
          key={row.id}
          icon={Tag}
          title={row.name || row.tag_name}
          subtitle={new Date(row.published_at).toLocaleDateString()}
          selected={row.id === id}
          onPress={() => select(row.id)}
        />
      ))}
    </Sheet>
  )
}

function Content({
  api,
  release,
  tab,
  search,
}: {
  api: Api
  release: ReleaseDetail
  tab: Tab
  search: string
}) {
  const c = useColors()
  const repo = release.repository
  const base = repo.html_url + "/blob/HEAD/"
  const files = useQuery({
    queryKey: ["releases", "files", release.id],
    queryFn: () => api.assets(release.id),
    enabled: tab === "Files",
  })
  const changes = useQuery({
    queryKey: ["releases", "unread", repo.id, search],
    queryFn: () => api.unread(repo.id, search),
    enabled: tab === "What’s new",
  })
  const readme = useQuery({
    queryKey: ["readme", repo.id],
    queryFn: () => api.readme(repo.id),
    enabled: tab === "README",
  })
  const active = { Files: files, README: readme, "What’s new": changes, Notes: null }[tab]
  if (tab === "README" && hasStatus(readme.error, 404))
    return <Text style={{ color: c.muted }}>This repository doesn’t have a README.</Text>
  if (active && !active.isSuccess)
    return active.isPending ? (
      <ActivityIndicator color={c.accent} />
    ) : (
      <Failure error={active.error} retry={() => active.refetch()} />
    )
  const rows = tab === "Notes" ? [release] : (changes.data ?? [])
  return (
    <FadeIn style={{ gap: 16 }}>
      {tab === "Files" ? (
        <Files files={files.data} />
      ) : tab === "README" && readme.data ? (
        <Notes
          body={readme.data.content}
          base={readme.data.html_url}
          page={readme.data.html_url}
          empty="This README is empty."
        />
      ) : (
        <ReleaseNotes rows={rows} combined={tab === "What’s new"} api={api} base={base} />
      )}
    </FadeIn>
  )
}
function ReleaseNotes({
  rows,
  combined,
  api,
  base,
}: {
  rows: ReleaseDetail[]
  combined: boolean
  api: Api
  base: string
}) {
  const c = useColors()
  const ids = summaryReleaseIds(rows)
  return (
    <>
      {rows.length > 0 && (
        <SummaryButton
          key={ids.join()}
          api={api}
          ids={ids}
          limited={ids.length < rows.length}
          base={base}
        />
      )}
      {rows.map((row) => (
        <View key={row.id} style={{ gap: 8 }}>
          {combined && (
            <Text style={[styles.title, { color: c.accent }]}>{row.name || row.tag_name}</Text>
          )}
          <Notes base={base} page={row.html_url} body={row.body} breaks />
        </View>
      ))}
    </>
  )
}

function SummaryButton({
  api,
  ids,
  base,
  limited,
}: {
  api: Api
  ids: number[]
  base: string
  limited: boolean
}) {
  const config = useQuery({
    queryKey: ["summaries"],
    queryFn: api.summaryConfig,
    staleTime: Infinity,
  })
  const summary = useMutation({ mutationFn: () => api.summarize(ids) })
  if (!config.data?.enabled) return null
  return (
    <>
      <Button
        title={
          summary.data
            ? "Close summary"
            : limited
              ? `Summarize newest ${ids.length} with Claude`
              : "Summarize with Claude"
        }
        secondary
        icon={Sparkles}
        busy={summary.isPending}
        onPress={() => (summary.data ? summary.reset() : summary.mutate())}
      />
      {summary.error && <Failure error={summary.error} />}
      {summary.data && <Notes base={base} page={base} body={summary.data.content} />}
    </>
  )
}

function shouldMarkRead(release: ReleaseDetail | undefined, group: Scope | null) {
  return (
    release &&
    group?.view === "inbox" &&
    !release.is_hidden &&
    !release.read_at &&
    !isSnoozed(release.snoozed_until)
  )
}
function Tabs({
  tab,
  setTab,
  combined,
}: {
  tab: Tab
  setTab: (next: Tab) => void
  combined: boolean
}) {
  const c = useColors()
  const tabs: Tab[] = ["Notes", "Files", "README"]
  if (combined) tabs.splice(1, 0, "What’s new")

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ gap: 6 }}
    >
      {tabs.map((name) => (
        <Pressable
          accessibilityRole="tab"
          accessibilityState={{ selected: tab === name }}
          key={name}
          onPress={() => setTab(name)}
          style={{
            backgroundColor: name === tab ? c.tint : c.fill,
            paddingHorizontal: 14,
            paddingVertical: 12,
            borderRadius: 12,
          }}
        >
          <Text
            style={{
              fontWeight: "600",
              fontSize: 14,
              color: name === tab ? c.accent : c.muted,
            }}
          >
            {name}
          </Text>
        </Pressable>
      ))}
    </ScrollView>
  )
}
function Footer({
  release,
  older,
  busy,
  toggle,
}: {
  release: ReleaseDetail
  older: number
  busy: boolean
  toggle: () => void
}) {
  return (
    <View style={[styles.bar, { paddingHorizontal: 18, paddingVertical: 10 }]}>
      <Button
        style={{ flex: 1 }}
        icon={release.read_at ? CircleDot : CheckCheck}
        busy={busy}
        title={
          release.read_at ? "Mark as unread" : older ? `Mark ${older + 1} as read` : "Mark as read"
        }
        onPress={toggle}
      />
      <IconButton
        icon={ExternalLink}
        label="Open on GitHub"
        onPress={() => openLink(release.html_url)}
      />
    </View>
  )
}
function Files({ files = [] }: { files?: ReleaseAsset[] }) {
  const c = useColors()
  return files.length ? (
    <Group>
      {files.map((file) => (
        <Option
          key={file.id}
          icon={Download}
          title={file.name}
          subtitle={formatFileSize(file.size)}
          onPress={() => openLink(file.url)}
        />
      ))}
    </Group>
  ) : (
    <Text style={{ color: c.muted }}>No attached files.</Text>
  )
}

function useDetail({ api, entry, scope, close }: Props) {
  const [id, setId] = useState(entry.id)
  const detail = useQuery({
    queryKey: ["releases", "detail", id],
    queryFn: () => api.detail(id),
    staleTime: 0,
  })
  const prefs = useQuery({ queryKey: ["preferences"], queryFn: api.preferences })
  const action = useAction()
  const { queue } = useUndo()
  const release = detail.data
  const group = id === entry.id ? scope : null
  const older = group ? entry.older_count : 0
  // Browsing other versions doesn't change that the entry was viewed.
  const [viewed, setViewed] = useState<ReleaseDetail>()
  if (release?.id === entry.id && release !== viewed) setViewed(release)
  function back() {
    if (action.isPending) return
    // An action on this repository that can still be undone decides what happens to the entry.
    const waiting = queue
      .getSnapshot()
      .some(({ repositoryId }) => repositoryId === entry.repository.id)
    if (prefs.data?.mark_read_after_viewing && !waiting && shouldMarkRead(viewed, scope)) {
      action.mutate(() => api.read(entry.id, scope))
    }
    close()
  }
  return { id, setId, detail, action, group, older, back }
}
