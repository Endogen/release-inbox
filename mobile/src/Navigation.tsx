import { Platform, type ViewProps } from "react-native"
import { requireNativeView } from "expo"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import type { View as Folder, ViewCounts } from "./client"
import { useDarkMode } from "./DisplayProvider"
import { useColors } from "./ui"

interface NavigationProps extends ViewProps {
  selectedIndex: number
  labels: string[]
  palette: string[]
  dark?: boolean
  onFolderSelected: (event: { nativeEvent: { index: number } }) => void
}

const NativeNavigation = requireNativeView<NavigationProps>("InboxNavigation")

export const folders: { id: Folder; title: string }[] = [
  { id: "inbox", title: "Inbox" },
  { id: "snoozed", title: "Snoozed" },
  { id: "read", title: "Read" },
  { id: "hidden", title: "Hidden" },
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
  const dark = useDarkMode()
  const { bottom } = useSafeAreaInsets()
  // UITabBar draws through the bottom safe area and positions its own items above it.
  const layout =
    Platform.OS === "ios"
      ? { height: (parseInt(Platform.Version, 10) >= 26 ? 62 : 49) + bottom, marginBottom: -bottom }
      : { height: 80 }
  return (
    <NativeNavigation
      style={layout}
      selectedIndex={folders.findIndex(({ id }) => id === view)}
      labels={folders.map(({ title, id }) => (counts ? `${title}, ${counts[id]}` : title))}
      palette={[c.bg, c.accent, c.muted, c.tint]}
      {...(Platform.OS === "ios" && { dark })}
      onFolderSelected={({ nativeEvent }) => select(folders[nativeEvent.index].id)}
    />
  )
}
