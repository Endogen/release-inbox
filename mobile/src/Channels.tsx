import { useMutation, useQuery } from "@tanstack/react-query"
import { ActivityIndicator, Text, View } from "react-native"
import { BellRing } from "lucide-react-native"
import type { Api, NotificationChannel, NotificationTestResult } from "./client"
import { Button, Failure, Group, styles, useColors } from "./ui"

const names: Record<NotificationChannel["name"], string> = {
  ntfy: "ntfy",
  telegram: "Telegram",
  "web-push": "Browser push",
  desktop: "Desktop",
}

export function Channels({ api }: { api: Api }) {
  const c = useColors()
  const channels = useQuery({ queryKey: ["channels"], queryFn: api.channels })
  const test = useMutation({ mutationFn: api.testNotifications })
  if (channels.isPending) return <ActivityIndicator color={c.accent} />
  if (channels.error) return <Failure error={channels.error} retry={() => channels.refetch()} />
  const configured = channels.data.some((channel) => channel.configured)
  return (
    <Group>
      <View style={{ padding: 16, gap: 12 }}>
        <Text style={[styles.title, { color: c.ink }]}>Sent by your server</Text>
        {channels.data.map(({ name, configured }) => (
          <View key={name} style={styles.row}>
            <Text style={{ color: c.ink, flex: 1 }}>{names[name]}</Text>
            <Text style={{ color: configured ? c.accent : c.muted }}>
              {configured ? "Configured" : "Not set up"}
            </Text>
          </View>
        ))}
        <Text style={[styles.caption, { color: c.muted }]}>
          {configured
            ? "Send a test to all configured server channels."
            : "Set up ntfy or Telegram on your server to be notified right away."}
        </Text>
        {configured && (
          <Button
            title="Send test"
            icon={BellRing}
            secondary
            busy={test.isPending}
            onPress={() => test.mutate()}
          />
        )}
        {test.error && <Failure error={test.error} />}
        {test.data && <Results channels={channels.data} result={test.data} />}
      </View>
    </Group>
  )
}

function Results({
  channels,
  result,
}: {
  channels: NotificationChannel[]
  result: NotificationTestResult
}) {
  const c = useColors()
  return (
    <View accessibilityLiveRegion="polite">
      {channels
        .filter((channel) => channel.configured)
        .map(({ name }) => {
          const sent = result.delivered[name]
          const inactive = name === "desktop" || name === "web-push"
          const message = inactive ? "No active receiver" : "No delivery reported"
          return (
            <Text key={name} style={{ color: sent || inactive ? c.ink : c.danger }}>
              {names[name]} · {sent ? "Test sent" : message}
            </Text>
          )
        })}
    </View>
  )
}
