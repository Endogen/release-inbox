import { useMemo, useRef, useState, type ReactNode } from "react"
import { Animated, PanResponder, StyleSheet, Text, View } from "react-native"
import { CheckCheck, Unplug } from "lucide-react-native"
import { confirmUnsubscribe, useAction } from "./Actions"
import type { Api, ReleaseListItem, Scope } from "./client"
import { swipeAction, wantsSwipe } from "./swipe"
import { useColors } from "./ui"

interface Props {
  item: ReleaseListItem
  scope: Scope
  api: Api
  children: ReactNode
}

export function SwipeRow(props: Props) {
  const { view } = props.scope
  if (view !== "inbox" && view !== "snoozed") return props.children
  return <Swipeable {...props} />
}

function Swipeable({ children, item, scope, api }: Props) {
  const c = useColors()
  const { mutate, isPending } = useAction()
  const width = useRef(0)
  const offset = useRef(new Animated.Value(0)).current
  const [hint, setHint] = useState<{ left: boolean; armed: boolean }>()
  const repo = item.repository
  const canUnsubscribe = !repo.unsubscribed_at
  const responder = useMemo(() => {
    function reset() {
      Animated.spring(offset, {
        toValue: 0,
        useNativeDriver: true,
        overshootClamping: true,
      }).start()
    }
    return PanResponder.create({
      onMoveShouldSetPanResponderCapture: (_, { dx, dy }) => !isPending && wantsSwipe(dx, dy),
      onPanResponderGrant: () => offset.stopAnimation(),
      onPanResponderMove: (_, { dx }) => {
        const left = dx < 0
        offset.setValue(canUnsubscribe ? dx : Math.min(dx, 0))
        const armed = !!swipeAction(dx, width.current, canUnsubscribe)
        setHint((old) => (old?.left === left && old.armed === armed ? old : { left, armed }))
      },
      onPanResponderTerminate: reset,
      onPanResponderRelease: (_, { dx }) => {
        reset()
        const action = swipeAction(dx, width.current, canUnsubscribe)
        if (action === "read") mutate(() => api.read(item.id, scope))
        if (action === "confirm")
          confirmUnsubscribe(repo, () => mutate(() => api.unsubscribe(repo.id)))
      },
    })
  }, [api, canUnsubscribe, isPending, item.id, mutate, offset, repo, scope])

  return (
    <View
      style={{ overflow: "hidden" }}
      onLayout={(e) => {
        width.current = e.nativeEvent.layout.width
      }}
    >
      {hint && <SwipeHint {...hint} older={item.older_count} />}
      <Animated.View
        {...responder.panHandlers}
        style={{ backgroundColor: c.card, transform: [{ translateX: offset }] }}
      >
        {children}
      </Animated.View>
    </View>
  )
}

function SwipeHint({ left, armed, older }: { left: boolean; armed: boolean; older: number }) {
  const c = useColors()
  const Icon = left ? CheckCheck : Unplug
  const read = older ? `Read all ${older + 1}` : "Mark read"
  return (
    <View
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      style={[
        StyleSheet.absoluteFill,
        {
          justifyContent: "center",
          alignItems: left ? "flex-end" : "flex-start",
          paddingHorizontal: 16,
          backgroundColor: left ? c.tint : c.warm,
        },
      ]}
    >
      <View style={{ alignItems: "center", gap: 4, opacity: armed ? 1 : 0.6 }}>
        <Icon size={22} color={left ? c.accent : c.danger} />
        <Text style={{ fontWeight: "600", color: left ? c.accent : c.danger }}>
          {left ? read : "Unsubscribe"}
        </Text>
      </View>
    </View>
  )
}
