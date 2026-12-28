import { Platform, Pressable, StyleSheet, Text, View, type ViewProps } from "react-native"
import { requireNativeView } from "expo"
import {
  AlarmClock,
  BookOpenCheck,
  EyeOff,
  Inbox as InboxIcon,
  type LucideIcon,
} from "lucide-react-native"
import type { View as Folder, ViewCounts } from "./client"
import { useColors } from "./ui"

interface AndroidProps extends ViewProps {
  selectedIndex: number
  labels: string[]
  palette: string[]
  onFolderSelected: (event: { nativeEvent: { index: number } }) => void
}

const AndroidNavigation =
  Platform.OS === "android" ? requireNativeView<AndroidProps>("InboxNavigation") : null

export const folders: { id: Folder; title: string; icon: LucideIcon }[] = [
  { id: "inbox", title: "Inbox", icon: InboxIcon },
  { id: "snoozed", title: "Snoozed", icon: AlarmClock },
  { id: "read", title: "Read", icon: BookOpenCheck },
  { id: "hidden", title: "Hidden", icon: EyeOff },
]

export function Navigation({
  view,
  counts,
  select,
}: {
  view: Folder
  counts?: ViewCounts
  select: (view: Folder) => void
}) {
  const c = useColors()
  if (AndroidNavigation) {
    return (
      <AndroidNavigation
        style={{ height: 80 }}
        selectedIndex={folders.findIndex(({ id }) => id === view)}
        labels={folders.map(({ title, id }) => (counts ? `${title}, ${counts[id]}` : title))}
        palette={[c.bg, c.accent, c.muted, c.tint]}
        onFolderSelected={({ nativeEvent }) => select(folders[nativeEvent.index].id)}
      />
    )
  }
  return (
    <View
      style={{
        flexDirection: "row",
        paddingVertical: 6,
        borderTopColor: c.border,
        borderTopWidth: StyleSheet.hairlineWidth,
      }}
    >
      {folders.map(({ id, title, icon: Icon }) => {
        const selected = view === id
        const color = selected ? c.accent : c.muted
        return (
          <Pressable
            key={id}
            onPress={() => select(id)}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            accessibilityLabel={counts ? `${title}, ${counts[id]}` : title}
            style={{ flex: 1, alignItems: "center", gap: 3 }}
          >
            <View
              style={{
                paddingVertical: 5,
                paddingHorizontal: 17,
                borderRadius: 18,
                backgroundColor: selected ? c.tint : "transparent",
              }}
            >
              <Icon color={color} size={22} strokeWidth={selected ? 2.3 : 1.75} />
            </View>
            <Text style={{ fontWeight: selected ? "700" : "500", fontSize: 12, color }}>
              {title}
            </Text>
          </Pressable>
        )
      })}
    </View>
  )
}
