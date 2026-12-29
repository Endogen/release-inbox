import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { Animated, Easing, StyleSheet, Text, useWindowDimensions } from "react-native"
import {
  PanGestureHandler,
  State,
  type PanGestureHandlerStateChangeEvent,
} from "react-native-gesture-handler"
import { CheckCheck, Unplug } from "lucide-react-native"
import { confirmUnsubscribe } from "./Actions"
import type { ReleaseListItem, Scope } from "./client"
import { readLater, unsubscribeLater } from "./deferred"
import { leaving, swipeAction, swipeThreshold } from "./swipe"
import { useColors } from "./ui"
import { useUndo } from "./undo"

const COLLAPSE_MS = 150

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

/**
 * A row to drag to either side. It follows the finger without JavaScript, which only decides what
 * happens at the end.
 */
function Swipeable({ children, item, scope }: Props) {
  const c = useColors()
  const { queue } = useUndo()
  const [done, setDone] = useState(false)
  const width = useRef(0)
  const height = useRef(0)
  const [collapse, setCollapse] = useState<Animated.Value>()
  // Rows span the window. What is behind them can wait for a quiet moment or the first touch.
  const threshold = swipeThreshold(useWindowDimensions().width)
  const [ready, setReady] = useState(false)
  useEffect(() => {
    const idle = requestIdleCallback(() => setReady(true), { timeout: 2000 })
    return () => cancelIdleCallback(idle)
  }, [])
  const repo = item.repository
  const canUnsubscribe = !repo.unsubscribed_at
  const [offset] = useState(() => new Animated.Value(0))
  const [follow] = useState(() =>
    Animated.event([{ nativeEvent: { translationX: offset } }], { useNativeDriver: true })
  )
  const translateX = useMemo(
    () =>
      offset.interpolate({ inputRange: [-1, 0, 1], outputRange: [-1, 0, canUnsubscribe ? 1 : 0] }),
    [canUnsubscribe, offset]
  )

  function reset(velocity = 0) {
    Animated.spring(offset, {
      toValue: 0,
      velocity,
      speed: 18,
      bounciness: 0,
      overshootClamping: true,
      useNativeDriver: true,
    }).start()
  }

  async function commit(action: "read" | "confirm", from: number, velocity: number) {
    setDone(true)
    const toValue = action === "read" ? -width.current : width.current
    const { duration, start } = leaving(toValue - from, velocity)
    const easing = Easing.bezier(0.3, Math.min(0.3 * start, 1), 0.6, 1)
    const left = animate(offset, { toValue, duration, easing, useNativeDriver: true })
    // The rows below follow while the last bit of this one leaves.
    await new Promise((resolve) => setTimeout(resolve, duration * 0.6))
    const remaining = new Animated.Value(height.current)
    setCollapse(remaining)
    await animate(remaining, {
      toValue: 0,
      duration: COLLAPSE_MS,
      easing: Easing.out(Easing.quad),
      useNativeDriver: false,
    })
    await left
    const scheduled = queue.schedule(
      action === "read" ? readLater(item, scope, item.older_count) : unsubscribeLater(repo, scope)
    )
    // The list drops the row while the action waits, unless it was already waiting.
    if (scheduled) return
    offset.setValue(0)
    setCollapse(undefined)
    setDone(false)
  }

  function changed({ nativeEvent }: PanGestureHandlerStateChangeEvent) {
    const { state, oldState, translationX: dx, velocityX: velocity } = nativeEvent
    if (state === State.BEGAN) setReady(true)
    if (state === State.ACTIVE) offset.stopAnimation()
    if (oldState !== State.ACTIVE) return
    const action =
      state === State.END ? swipeAction(dx, width.current, canUnsubscribe, velocity) : null
    if (action === "read") void commit(action, dx, velocity)
    // The question interrupts the movement.
    else if (action)
      confirmUnsubscribe(
        repo,
        () => void commit(action, dx, 0),
        () => reset()
      )
    else reset(velocity)
  }

  return (
    <Animated.View
      pointerEvents={done ? "none" : "auto"}
      style={{ overflow: "hidden", height: collapse }}
      onLayout={(e) => {
        width.current = e.nativeEvent.layout.width
        height.current = e.nativeEvent.layout.height
      }}
    >
      {ready && (
        <Fragment key={threshold}>
          <SwipeHint left offset={offset} threshold={threshold} older={item.older_count} />
          {canUnsubscribe && <SwipeHint offset={offset} threshold={threshold} />}
        </Fragment>
      )}
      <PanGestureHandler
        enabled={!done}
        activeOffsetX={[-10, 10]}
        failOffsetY={[-10, 10]}
        onGestureEvent={follow}
        onHandlerStateChange={changed}
      >
        <Animated.View style={{ backgroundColor: c.card, transform: [{ translateX }] }}>
          {children}
        </Animated.View>
      </PanGestureHandler>
    </Animated.View>
  )
}

function animate(value: Animated.Value, config: Animated.TimingAnimationConfig) {
  return new Promise<void>((resolve) => {
    Animated.timing(value, config).start(() => resolve())
  })
}

/** What a swipe to one side does. It stands out once the row is dragged far enough. */
function SwipeHint({
  left = false,
  offset,
  threshold,
  older = 0,
}: {
  left?: boolean
  offset: Animated.Value
  threshold: number
  older?: number
}) {
  const c = useColors()
  const Icon = left ? CheckCheck : Unplug
  const read = older ? `Read all ${older + 1}` : "Mark read"
  const [{ visible, armed }] = useState(() => {
    const distance = left ? Animated.multiply(offset, -1) : offset
    return {
      visible: distance.interpolate({
        inputRange: [0, 1],
        outputRange: [0, 1],
        extrapolate: "clamp",
      }),
      armed: distance.interpolate({
        inputRange: [threshold * 0.85, threshold],
        outputRange: [0.6, 1],
        extrapolate: "clamp",
      }),
    }
  })
  return (
    <Animated.View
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
          opacity: visible,
        },
      ]}
    >
      <Animated.View style={{ alignItems: "center", gap: 4, opacity: armed }}>
        <Icon size={22} color={left ? c.accent : c.danger} />
        <Text style={{ fontWeight: "600", color: left ? c.accent : c.danger }}>
          {left ? read : "Unsubscribe"}
        </Text>
      </Animated.View>
    </Animated.View>
  )
}
