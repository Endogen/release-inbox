import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react"
import {
  AccessibilityInfo,
  Animated,
  Dimensions,
  Easing,
  StyleSheet,
  View,
  type CellRendererProps,
  type LayoutChangeEvent,
  type StyleProp,
  type ViewStyle,
} from "react-native"

const FADE_HEIGHT = 28
const BLEND_HEIGHT = 20

// The setting is only available asynchronously. Later components start with the known value.
let lastReduced = false

export function useReduceMotion() {
  const [reduced, setReduced] = useState(lastReduced)
  useEffect(() => {
    function update(value: boolean) {
      lastReduced = value
      setReduced(value)
    }
    const listener = AccessibilityInfo.addEventListener("reduceMotionChanged", update)
    void AccessibilityInfo.isReduceMotionEnabled().then(update)
    return () => listener.remove()
  }, [])
  return reduced
}

/** Fades its children in once, when they mount. */
export function FadeIn({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const [opacity] = useState(() => new Animated.Value(0))
  useEffect(() => {
    const animation = Animated.timing(opacity, {
      toValue: 1,
      duration: 180,
      useNativeDriver: true,
    })
    animation.start()
    return () => animation.stop()
  }, [opacity])
  return <Animated.View style={[style, { opacity }]}>{children}</Animated.View>
}

/** Moves its children up into place when they mount. */
export function SlideUp({
  children,
  style,
}: {
  children: ReactNode
  style?: StyleProp<ViewStyle>
}) {
  const reduced = useReduceMotion()
  const [offset] = useState(() => new Animated.Value(320))
  useEffect(() => {
    const animation = Animated.timing(offset, {
      toValue: 0,
      duration: 280,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    })
    animation.start()
    return () => animation.stop()
  }, [offset])
  return (
    <Animated.View style={[style, !reduced && { transform: [{ translateY: offset }] }]}>
      {children}
    </Animated.View>
  )
}

interface Edges {
  scroll: Animated.Value
  viewport: Animated.Value
  content: Animated.Value
  reduced: boolean
}

const EdgeContext = createContext<Edges | null>(null)

/** Tracks a list's scroll position for `ScrollEdges` and `EdgeCell`, without rerendering it. */
export function useScrollEdges() {
  const reduced = useReduceMotion()
  const [values] = useState(() => ({
    scroll: new Animated.Value(0),
    viewport: new Animated.Value(Dimensions.get("window").height),
    content: new Animated.Value(0),
  }))
  const [scrollProps] = useState(() => ({
    scrollEventThrottle: 16,
    onScroll: Animated.event([{ nativeEvent: { contentOffset: { y: values.scroll } } }], {
      useNativeDriver: true,
    }),
    onLayout: (e: LayoutChangeEvent) => values.viewport.setValue(e.nativeEvent.layout.height),
    onContentSizeChange: (_width: number, height: number) => values.content.setValue(height),
  }))
  const edges = useMemo(() => ({ ...values, reduced }), [values, reduced])
  return { edges, scrollProps, listProps: { ...scrollProps, CellRendererComponent: EdgeCell } }
}

/**
 * Softens the top and bottom of a list while there is more to scroll to on that side, and
 * always blends the list's ``color`` into the ``surrounding`` one.
 */
export function ScrollEdges({
  edges,
  color,
  surrounding,
  children,
}: {
  edges: Edges
  color: string
  surrounding: string
  children: ReactNode
}) {
  const [{ above, below }] = useState(() => {
    const { scroll, viewport, content } = edges
    return {
      above: ramp(scroll),
      below: ramp(Animated.subtract(content, Animated.add(scroll, viewport))),
    }
  })
  return (
    <EdgeContext value={edges}>
      <View style={{ flex: 1 }}>
        {children}
        <Fade style={{ top: 0, opacity: above }} direction="to bottom" color={color} />
        <Fade style={{ bottom: 0, opacity: below }} direction="to top" color={color} />
        {/* Rounding can leave a pixel of the list uncovered, so these reach past it. */}
        <Blend style={{ top: -1 }} direction="to bottom" color={surrounding} />
        <Blend style={{ bottom: -1 }} direction="to top" color={surrounding} />
      </View>
    </EdgeContext>
  )
}

/** A scroll view with the soft edges of a list. */
export function SoftScrollView({
  color,
  surrounding,
  ...props
}: {
  color: string
  surrounding: string
  contentContainerStyle?: StyleProp<ViewStyle>
  children: ReactNode
}) {
  const { edges, scrollProps } = useScrollEdges()
  return (
    <ScrollEdges edges={edges} color={color} surrounding={surrounding}>
      <Animated.ScrollView style={{ backgroundColor: color }} {...scrollProps} {...props} />
    </ScrollEdges>
  )
}

function ramp(distance: Animated.Value | Animated.AnimatedInterpolation<number>) {
  return distance.interpolate({
    inputRange: [0, FADE_HEIGHT],
    outputRange: [0, 1],
    extrapolate: "clamp",
  })
}

function Fade({
  direction,
  color,
  style,
}: {
  direction: string
  color: string
  style: Animated.WithAnimatedValue<ViewStyle>
}) {
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.fade,
        { experimental_backgroundImage: `linear-gradient(${direction}, ${color}, ${color}00)` },
        style,
      ]}
    />
  )
}

function Blend({
  direction,
  color,
  style,
}: {
  direction: string
  color: string
  style: ViewStyle
}) {
  // Eased at both ends, as a linear gradient shows a faint line where it starts and stops.
  const stops = ["ff", "d7", "80", "29", "00"].map((alpha) => color + alpha).join(", ")
  return (
    <View
      pointerEvents="none"
      style={[
        styles.fade,
        {
          height: BLEND_HEIGHT,
          experimental_backgroundImage: `linear-gradient(${direction}, ${stops})`,
        },
        style,
      ]}
    />
  )
}

/** A list cell that shrinks and fades by how much of it has scrolled past either edge. */
function EdgeCell<T>({ children, style, onLayout, onFocusCapture }: CellRendererProps<T>) {
  const edges = useContext(EdgeContext)
  if (!edges) throw new Error("Missing ScrollEdges")
  const { scroll, viewport, reduced } = edges
  const [{ top, height, opacity, scale }] = useState(() => {
    const top = new Animated.Value(0)
    const height = new Animated.Value(1)
    const visible = (distance: Animated.AnimatedSubtraction<number>) =>
      Animated.divide(distance, height).interpolate({
        inputRange: [0, 1],
        outputRange: [0, 1],
        extrapolate: "clamp",
      })
    const shown = Animated.multiply(
      visible(Animated.subtract(Animated.add(top, height), scroll)),
      visible(Animated.subtract(Animated.add(scroll, viewport), top))
    )
    return {
      top,
      height,
      // Screen readers skip fully transparent rows, so those out of sight stay above zero.
      opacity: shown.interpolate({ inputRange: [0, 1], outputRange: [0.1, 1] }),
      scale: shown.interpolate({ inputRange: [0, 1], outputRange: [0.9, 1] }),
    }
  })
  return (
    <Animated.View
      // FlatList needs this to keep a focused row mounted; Animated's types leave it out.
      {...{ onFocusCapture }}
      style={[style, { opacity }, !reduced && { transform: [{ scale }] }]}
      onLayout={(e: LayoutChangeEvent) => {
        const { layout } = e.nativeEvent
        top.setValue(layout.y)
        // A dismissed row collapses to nothing before it leaves the list.
        height.setValue(Math.max(layout.height, 1))
        onLayout?.(e)
      }}
    >
      {children}
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  fade: { position: "absolute", left: 0, right: 0, height: FADE_HEIGHT },
})
