import { useMemo, useRef, useState, type ReactNode } from "react"
import { Animated, PanResponder, StyleSheet, Text, View } from "react-native"
import { CheckCheck, Unplug } from "lucide-react-native"
import { confirmUnsubscribe } from "./Actions"
import type { ReleaseListItem, Scope } from "./client"
import { readLater, unsubscribeLater } from "./deferred"
import { swipeAction, wantsSwipe } from "./swipe"
import { useColors } from "./ui"
import { useUndo } from "./undo"

interface Props {
  item: ReleaseListItem
  scope: Scope
  children: ReactNode
}

export function SwipeRow(props: Props) {
  const { view } = props.scope
  if (view !== "inbox" && view !== "snoozed") return props.children
  return <Swipeable key={props.item.id} {...props} />
}

function Swipeable({ children, item, scope }: Props) {
  const c = useColors()
  const { queue } = useUndo()
  const [leaving, setLeaving] = useState(false)
  const width = useRef(0)
  const height = useRef(0)
  const [collapse, setCollapse] = useState<Animated.Value>()
  const offset = useRef(new Animated.Value(0)).current
  const [hint, setHint] = useState<Hint>()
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
    async function commit(action: "read" | "confirm") {
      setLeaving(true)
      await animate(offset, action === "read" ? -width.current : width.current, 180, true)
      const remaining = new Animated.Value(height.current)
      setCollapse(remaining)
      await animate(remaining, 0, 130, false)
      const scheduled = queue.schedule(
        action === "read" ? readLater(item, scope, item.older_count) : unsubscribeLater(repo, scope)
      )
      // The list drops the row while the action waits, unless it was already waiting.
      if (scheduled) return
      offset.setValue(0)
      setCollapse(undefined)
      setLeaving(false)
    }
    return PanResponder.create({
      onMoveShouldSetPanResponderCapture: (_, { dx, dy }) => !leaving && wantsSwipe(dx, dy),
      onPanResponderGrant: () => offset.stopAnimation(),
      onPanResponderMove: (_, { dx }) => {
        const left = dx < 0
        offset.setValue(canUnsubscribe ? dx : Math.min(dx, 0))
        const armed = !!swipeAction(dx, width.current, canUnsubscribe)
        setHint((old) => nextHint(old, left, armed))
      },
      onPanResponderTerminate: reset,
      onPanResponderRelease: (_, { dx }) => {
        const action = swipeAction(dx, width.current, canUnsubscribe)
        if (!action) return reset()
        if (action === "confirm") return confirmUnsubscribe(repo, () => void commit(action), reset)
        void commit(action)
      },
    })
  }, [canUnsubscribe, item, leaving, offset, queue, repo, scope])

  return (
    <Animated.View
      pointerEvents={leaving ? "none" : "auto"}
      style={{ overflow: "hidden", height: collapse }}
      onLayout={(e) => {
        width.current = e.nativeEvent.layout.width
        height.current = e.nativeEvent.layout.height
      }}
    >
      {hint && <SwipeHint {...hint} older={item.older_count} />}
      <Animated.View
        {...responder.panHandlers}
        style={{ backgroundColor: c.card, transform: [{ translateX: offset }] }}
      >
        {children}
      </Animated.View>
    </Animated.View>
  )
}

function animate(
  value: Animated.Value,
  toValue: number,
  duration: number,
  useNativeDriver: boolean
) {
  return new Promise<void>((resolve) => {
    Animated.timing(value, { toValue, duration, useNativeDriver }).start(() => resolve())
  })
}

type Hint = { left: boolean; armed: boolean }

function nextHint(old: Hint | undefined, left: boolean, armed: boolean) {
  return old?.left === left && old.armed === armed ? old : { left, armed }
}

function SwipeHint({ left, armed, older }: Hint & { older: number }) {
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
