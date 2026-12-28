import { useState } from "react"
import { Alert, Text, View } from "react-native"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import {
  AlarmClock,
  AlarmClockOff,
  Bell,
  BellOff,
  CheckCheck,
  CircleDot,
  Clock,
  ExternalLink,
  Eye,
  EyeOff,
  Tag,
  Unplug,
} from "lucide-react-native"
import { snoozeOptions } from "../../frontend/src/features/releases/snooze-times"
import { isSnoozed } from "./client"
import type { Api, Release, ReleaseDetail, Repository, Scope } from "./client"
import { Button, Failure, Field, openLink, Option, Sheet, useColors } from "./ui"
import { readLater, unsubscribeLater } from "./deferred"
import { useUndo } from "./undo"

interface Props {
  api: Api
  release: Release
  scope: Scope | null
  older: number
  close: () => void
  onMove: () => void
}

export function useAction() {
  const cache = useQueryClient()
  return useMutation({
    mutationFn: (run: () => Promise<unknown>) => run(),
    onSuccess: () => {
      void cache.invalidateQueries({ queryKey: ["releases"] })
    },
    onError: (error) => Alert.alert("Couldn’t update the inbox", error.message),
  })
}

export function confirmUnsubscribe(repo: Repository, confirm: () => void, cancel?: () => void) {
  Alert.alert(
    "Stop watching on GitHub?",
    `This ends all GitHub notifications for ${repo.full_name} and marks its releases as read.`,
    [
      { text: "Cancel", style: "cancel", onPress: cancel },
      {
        text: "Unsubscribe",
        style: "destructive",
        onPress: confirm,
      },
    ]
  )
}

export function Actions({ api, release, scope, older, close, onMove }: Props) {
  const [panel, setPanel] = useState<"actions" | "snooze" | "hide">("actions")
  const action = useAction()
  const { queue, offer } = useUndo()
  const { repository: repo, id } = release
  const detail = useQuery({
    queryKey: ["releases", "detail", id],
    queryFn: () => api.detail(id),
    enabled: release.is_hidden,
  })
  function run(request: () => Promise<unknown>, done = onMove) {
    if (!action.isPending) action.mutate(request, { onSuccess: done })
  }
  const dismiss = action.isPending ? () => {} : close
  if (panel === "snooze")
    return (
      <Sheet title="Snooze until" close={dismiss}>
        {snoozeOptions(new Date()).map(({ id: key, label, until }) => (
          <Option
            key={key}
            icon={Clock}
            title={label}
            subtitle={until.toLocaleString()}
            disabled={action.isPending}
            onPress={() =>
              run(
                () => api.snooze(id, until, scope),
                () => {
                  onMove()
                  offer(
                    {
                      id: `snooze-${id}`,
                      message: `Snoozed until ${until.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}`,
                      detail: repo.full_name,
                    },
                    () => api.unsnooze(id, scope !== null)
                  )
                }
              )
            }
          />
        ))}
      </Sheet>
    )
  if (panel === "hide")
    return (
      <Sheet title="Hide releases" close={dismiss}>
        <HideForm
          api={api}
          release={release}
          pending={action.isPending}
          save={(pattern) => run(() => api.hide(repo.id, pattern))}
        />
      </Sheet>
    )
  return (
    <Sheet title={repo.full_name} close={dismiss}>
      <View pointerEvents={action.isPending ? "none" : "auto"}>
        <Triage
          api={api}
          release={release}
          scope={scope}
          older={older}
          run={run}
          markRead={() => {
            queue.schedule(readLater(release, scope, older))
            onMove()
          }}
          snooze={() => setPanel("snooze")}
        />
        <Mute
          muted={Boolean(repo.notifications_muted_at)}
          toggle={(muted) =>
            run(
              () => api.mute(repo.id, muted),
              () => {
                close()
                offer(
                  {
                    id: `mute-${repo.id}`,
                    message: muted ? "Repository muted" : "Repository unmuted",
                    detail: repo.full_name,
                  },
                  () => api.mute(repo.id, !muted)
                )
              }
            )
          }
        />
        {release.is_hidden ? (
          <ShowAgain
            error={detail.error}
            detail={detail.data}
            remove={(rule) => run(() => api.unhide(rule))}
          />
        ) : (
          <Option icon={EyeOff} title="Hide by name or tag" onPress={() => setPanel("hide")} />
        )}
        <Option
          icon={ExternalLink}
          title="Open on GitHub"
          onPress={() => {
            close()
            openLink(release.html_url)
          }}
        />
        {!repo.unsubscribed_at && (
          <Option
            danger
            icon={Unplug}
            title="Unsubscribe"
            onPress={() =>
              confirmUnsubscribe(repo, () => {
                queue.schedule(unsubscribeLater(repo, scope))
                onMove()
              })
            }
          />
        )}
      </View>
    </Sheet>
  )
}

function ShowAgain({
  detail,
  error,
  remove,
}: {
  detail?: ReleaseDetail
  error: Error | null
  remove: (id: number) => void
}) {
  if (error) return <Failure error={error} />
  if (!detail) return null
  return (
    <>
      {detail.hide_rules.map((rule) => (
        <Option
          key={rule.id}
          title={`Remove rule “${rule.pattern}”`}
          icon={Eye}
          subtitle={`Matches ${rule.match_count} releases`}
          onPress={() => remove(rule.id)}
        />
      ))}
    </>
  )
}

function HideForm({
  api,
  release,
  pending,
  save,
}: {
  api: Api
  release: Release
  pending: boolean
  save: (pattern: string) => void
}) {
  const c = useColors()
  const [value, setValue] = useState(release.tag_name)
  const pattern = value.trim()
  const repo = release.repository
  const preview = useQuery({
    queryKey: ["releases", "preview", repo.id, pattern],
    queryFn: () => api.preview(repo.id, pattern),
    enabled: !!pattern,
  })
  return (
    <View style={{ padding: 18, gap: 16 }}>
      <Field
        icon={Tag}
        label="Name or tag pattern"
        value={value}
        onChangeText={setValue}
        maxLength={255}
      />
      <Text style={{ color: c.muted }}>
        Use * for any text or ? for one character. This rule also applies to future releases of{" "}
        {repo.full_name}.
      </Text>
      {preview.error && <Failure error={preview.error} />}
      {preview.data?.matches.slice(0, 4).map((row) => (
        <Text key={row.id} numberOfLines={1} style={{ color: c.ink }}>
          {row.name || row.tag_name}
        </Text>
      ))}
      <Button
        title={preview.data ? `Hide matches (${preview.data.total})` : "Hide matches"}
        disabled={!preview.data?.total}
        onPress={() => save(pattern)}
        busy={pending}
      />
    </View>
  )
}

function Triage({
  api,
  release,
  scope,
  older,
  run,
  markRead,
  snooze,
}: Pick<Props, "api" | "release" | "scope" | "older"> & {
  run: (request: () => Promise<unknown>) => void
  markRead: () => void
  snooze: () => void
}) {
  const { id } = release
  const group = older
    ? `Includes ${older} older ${older === 1 ? "release" : "releases"} in this view`
    : undefined
  return (
    <>
      {release.read_at ? (
        <Option
          icon={CircleDot}
          title="Mark as unread"
          onPress={() => run(() => api.markUnread(id))}
        />
      ) : (
        <Option icon={CheckCheck} title="Mark as read" subtitle={group} onPress={markRead} />
      )}
      {!release.is_hidden &&
        !release.read_at &&
        (isSnoozed(release.snoozed_until) ? (
          <Option
            icon={AlarmClockOff}
            title="Return to inbox"
            onPress={() => run(() => api.unsnooze(id, scope !== null))}
          />
        ) : (
          <Option icon={AlarmClock} title="Snooze" subtitle={group} onPress={snooze} />
        ))}
    </>
  )
}

function Mute({ muted, toggle }: { muted: boolean; toggle: (muted: boolean) => void }) {
  return (
    <Option
      icon={muted ? Bell : BellOff}
      title={muted ? "Unmute repository" : "Mute repository"}
      onPress={() => toggle(!muted)}
    />
  )
}
