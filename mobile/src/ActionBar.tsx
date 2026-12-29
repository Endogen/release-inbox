import { useEffect, useState } from "react"
import { Animated, Pressable, Text, View } from "react-native"
import { X } from "lucide-react-native"
import { useReduceMotion } from "./motion"
import { IconButton, styles, useColors } from "./ui"

/** Overlays the bottom of its parent with a message and what can be done about it. */
export function ActionBar<T extends { message: string; detail: string }>({
  notice,
  action,
  onAction,
  onDismiss,
}: {
  notice: T | undefined
  action: string
  onAction: (notice: T) => void
  onDismiss?: (notice: T) => void
}) {
  const c = useColors()
  const reduced = useReduceMotion()
  // The last notice stays rendered while the bar fades out.
  const [shown, setShown] = useState(notice)
  if (notice && notice !== shown) setShown(notice)
  const [progress] = useState(() => new Animated.Value(0))
  useEffect(() => {
    const animation = Animated.timing(progress, {
      toValue: notice ? 1 : 0,
      duration: 180,
      useNativeDriver: true,
    })
    animation.start(({ finished }) => {
      if (finished && !notice) setShown(undefined)
    })
    return () => animation.stop()
  }, [notice, progress])
  if (!shown) return null
  const translateY = progress.interpolate({ inputRange: [0, 1], outputRange: [16, 0] })
  return (
    <Animated.View
      pointerEvents={notice ? "auto" : "none"}
      style={[
        styles.row,
        {
          position: "absolute",
          left: 12,
          right: 12,
          bottom: 12,
          gap: 0,
          paddingLeft: 16,
          paddingRight: 4,
          paddingVertical: 6,
          borderRadius: 16,
          borderWidth: 1,
          borderColor: c.border,
          backgroundColor: c.card,
          boxShadow: "0 4px 16px #0000002e",
          opacity: progress,
        },
        !reduced && { transform: [{ translateY }] },
      ]}
    >
      <View style={{ flex: 1, marginRight: 10 }}>
        <Text numberOfLines={1} style={{ color: c.ink, fontSize: 15, fontWeight: "600" }}>
          {shown.message}
        </Text>
        <Text numberOfLines={1} style={[styles.caption, { color: c.muted }]}>
          {shown.detail}
        </Text>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${action}: ${shown.message}, ${shown.detail}`}
        onPress={() => onAction(shown)}
        style={({ pressed }) => ({
          minHeight: 44,
          justifyContent: "center",
          paddingHorizontal: 16,
          borderRadius: 12,
          backgroundColor: pressed ? c.tint : "transparent",
        })}
      >
        <Text style={{ color: c.accent, fontSize: 16, fontWeight: "600" }}>{action}</Text>
      </Pressable>
      {onDismiss && (
        <IconButton icon={X} label={`Dismiss: ${shown.message}`} onPress={() => onDismiss(shown)} />
      )}
    </Animated.View>
  )
}
