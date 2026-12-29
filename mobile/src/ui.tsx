import { useEffect, useState, type ReactNode } from "react"
import {
  ActivityIndicator,
  Alert,
  Image,
  Keyboard,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputProps,
  type ViewStyle,
} from "react-native"
import { SafeAreaProvider, SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context"
import { AlertCircle, ChevronRight, X, type LucideIcon } from "lucide-react-native"
import { useDarkMode } from "./DisplayProvider"
import { webLink, type Repository } from "./client"
import { SlideUp } from "./motion"

const light = {
  bg: "#fafafd",
  card: "#ffffff",
  ink: "#19192b",
  muted: "#656779",
  border: "#e5e5ee",
  fill: "#f0f0f6",
  accent: "#5039ed",
  tint: "#edebff",
  danger: "#b83232",
  warning: "#a74912",
  warm: "#fff0de",
}
const dark: typeof light = {
  bg: "#101018",
  card: "#191923",
  ink: "#f5f4ff",
  muted: "#b1afc5",
  border: "#31313e",
  fill: "#262632",
  accent: "#b5a9ff",
  tint: "#332c62",
  danger: "#ff9393",
  warning: "#ffc18c",
  warm: "#492918",
}

export const useColors = () => (useDarkMode() ? dark : light)

export const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 10 },
  wrap: { flexDirection: "row", alignItems: "center", gap: 7, flexWrap: "wrap" },
  page: { flex: 1, width: "100%", maxWidth: 780, alignSelf: "center" },
  group: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 18, overflow: "hidden" },
  heading: { fontSize: 26, fontWeight: "700", letterSpacing: -0.8 },
  title: { fontSize: 17, fontWeight: "600", letterSpacing: -0.3 },
  body: { fontSize: 16, lineHeight: 23 },
  caption: { fontSize: 13, lineHeight: 18 },
  label: { fontSize: 12, letterSpacing: 1.2, fontWeight: "700", textTransform: "uppercase" },
  bar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  centered: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24, gap: 12 },
})

export function openLink(raw: string) {
  const url = webLink(raw)
  if (url) Linking.openURL(url).catch(() => Alert.alert("Couldn’t open this link", url))
}

export function IconButton({
  icon: Icon,
  label,
  onPress,
  busy = false,
}: {
  icon: LucideIcon
  label: string
  onPress: () => void
  busy?: boolean
}) {
  const c = useColors()
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={busy}
      onPress={onPress}
      style={({ pressed }) => ({
        width: 44,
        height: 44,
        borderRadius: 22,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: pressed ? c.tint : "transparent",
      })}
    >
      {busy ? (
        <ActivityIndicator color={c.accent} />
      ) : (
        <Icon size={22} strokeWidth={1.9} color={c.ink} />
      )}
    </Pressable>
  )
}

export function Button({
  title,
  onPress,
  icon: Icon,
  secondary = false,
  busy = false,
  disabled = false,
  style,
}: {
  title: string
  onPress: () => void
  icon?: LucideIcon
  secondary?: boolean
  busy?: boolean
  disabled?: boolean
  style?: ViewStyle
}) {
  const c = useColors()
  const color = secondary ? c.accent : "#fff"
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      disabled={disabled || busy}
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        {
          justifyContent: "center",
          paddingHorizontal: 16,
          minHeight: 50,
          paddingVertical: 12,
          borderRadius: 15,
          backgroundColor: secondary ? c.tint : "#5039ed",
          opacity: disabled ? 0.5 : pressed ? 0.75 : 1,
        },
        style,
      ]}
    >
      {busy ? (
        <ActivityIndicator color={color} />
      ) : (
        <>
          {Icon && <Icon color={color} size={19} />}
          <Text style={{ color, fontSize: 16, fontWeight: "600", flexShrink: 1 }}>{title}</Text>
        </>
      )}
    </Pressable>
  )
}

export function Field({
  label,
  icon: Icon,
  end,
  ...props
}: TextInputProps & { label: string; icon: LucideIcon; end?: ReactNode }) {
  const c = useColors()
  const [focused, setFocused] = useState(false)
  return (
    <View style={{ gap: 7 }}>
      <Text style={{ color: c.ink, fontSize: 14, fontWeight: "600" }}>{label}</Text>
      <View
        style={[
          styles.row,
          {
            backgroundColor: c.card,
            borderColor: focused ? c.accent : c.border,
            borderWidth: 1,
            borderRadius: 14,
            minHeight: 52,
            paddingLeft: 14,
            paddingRight: end ? 4 : 14,
          },
        ]}
      >
        <Icon color={focused ? c.accent : c.muted} size={19} />
        <TextInput
          autoCorrect={false}
          autoCapitalize="none"
          accessibilityLabel={label}
          placeholderTextColor={c.muted}
          style={{ color: c.ink, fontSize: 16, flex: 1, paddingVertical: 12 }}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          {...props}
        />
        {end}
      </View>
    </View>
  )
}

export function Group({ children }: { children: ReactNode }) {
  const c = useColors()
  return (
    <View style={[styles.group, { backgroundColor: c.card, borderColor: c.border }]}>
      {children}
    </View>
  )
}

export function Option({
  title,
  subtitle,
  icon: Icon,
  onPress,
  danger = false,
  selected = false,
  disabled = false,
}: {
  title: string
  subtitle?: string
  icon: LucideIcon
  onPress: () => void
  danger?: boolean
  selected?: boolean
  disabled?: boolean
}) {
  const c = useColors()
  const color = danger ? c.danger : selected ? c.accent : c.ink
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        {
          paddingHorizontal: 16,
          paddingVertical: 15,
          minHeight: 55,
          gap: 14,
          opacity: disabled ? 0.6 : 1,
          backgroundColor: pressed || selected ? c.tint : c.card,
        },
      ]}
    >
      <Icon color={color} size={21} />
      <View style={{ flex: 1, gap: 3 }}>
        <Text style={{ color, fontSize: 16, fontWeight: "500" }}>{title}</Text>
        {!!subtitle && <Text style={[styles.caption, { color: c.muted }]}>{subtitle}</Text>}
      </View>
      <ChevronRight size={17} color={c.muted} />
    </Pressable>
  )
}

/**
 * Space the Android keyboard takes above the bottom safe area. Edge-to-edge windows aren't
 * resized for it. Always 0 on iOS, where views can avoid it themselves.
 */
export function useKeyboardHeight() {
  const [height, setHeight] = useState(0)
  useEffect(() => {
    if (Platform.OS !== "android") return
    const listeners = [
      Keyboard.addListener("keyboardDidShow", (event) => setHeight(event.endCoordinates.height)),
      Keyboard.addListener("keyboardDidHide", () => setHeight(0)),
    ]
    return () => listeners.forEach((listener) => listener.remove())
  }, [])
  return height
}

// Native modals have a separate view hierarchy and need their own inset measurements.
export function Screen({
  close,
  background,
  children,
}: {
  close: () => void
  background: string
  children: ReactNode
}) {
  return (
    <Modal animationType="slide" onRequestClose={close}>
      <SafeAreaProvider style={{ backgroundColor: background }}>
        <SafeAreaView style={{ flex: 1 }}>{children}</SafeAreaView>
      </SafeAreaProvider>
    </Modal>
  )
}

export function Sheet({
  title,
  close,
  children,
}: {
  title: string
  close: () => void
  children: ReactNode
}) {
  const c = useColors()
  const keyboard = useKeyboardHeight()
  // The iOS keyboard covers the bottom safe area, which the sheet keeps free itself.
  const { bottom } = useSafeAreaInsets()
  return (
    <Modal transparent animationType="fade" onRequestClose={close}>
      <SafeAreaProvider>
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          keyboardVerticalOffset={-bottom}
          style={{
            flex: 1,
            justifyContent: "flex-end",
            backgroundColor: "#07091c66",
            paddingBottom: keyboard,
          }}
        >
          <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityLabel="Dismiss" />
          <SlideUp style={{ width: "100%", maxWidth: 680, alignSelf: "center", maxHeight: "88%" }}>
            <SafeAreaView
              edges={["bottom"]}
              style={{
                flexShrink: 1,
                backgroundColor: c.card,
                borderTopLeftRadius: 24,
                borderTopRightRadius: 24,
                paddingBottom: 8,
              }}
            >
              <View
                style={[
                  styles.bar,
                  {
                    paddingLeft: 18,
                    borderBottomWidth: StyleSheet.hairlineWidth,
                    borderColor: c.border,
                  },
                ]}
              >
                <Text numberOfLines={1} style={[styles.title, { flex: 1, color: c.ink }]}>
                  {title}
                </Text>
                <IconButton icon={X} label="Close" onPress={close} />
              </View>
              <ScrollView keyboardShouldPersistTaps="handled">{children}</ScrollView>
            </SafeAreaView>
          </SlideUp>
        </KeyboardAvoidingView>
      </SafeAreaProvider>
    </Modal>
  )
}

export function Avatar({ repo, size = 42 }: { repo: Repository; size?: number }) {
  const [failed, setFailed] = useState(false)
  const c = useColors()
  const style = { width: size, height: size, borderRadius: size * 0.3, backgroundColor: c.fill }
  const uri = webLink(repo.owner_avatar_url)
  if (!failed && uri?.startsWith("https:"))
    return <Image source={{ uri }} style={style} onError={() => setFailed(true)} />
  return (
    <View style={[style, { alignItems: "center", justifyContent: "center" }]}>
      <Text style={[styles.title, { color: c.accent }]}>{repo.full_name[0]?.toUpperCase()}</Text>
    </View>
  )
}

export function Chip({ text, warn = false }: { text: string; warn?: boolean }) {
  const c = useColors()
  return (
    <View
      style={{
        paddingHorizontal: 8,
        paddingVertical: 3,
        borderRadius: 7,
        backgroundColor: warn ? c.warm : c.tint,
        maxWidth: "100%",
      }}
    >
      <Text
        numberOfLines={1}
        style={{ color: warn ? c.warning : c.accent, fontSize: 12, fontWeight: "600" }}
      >
        {text}
      </Text>
    </View>
  )
}

export function Failure({ error, retry }: { error: Error; retry?: () => void }) {
  const c = useColors()
  return (
    <View accessibilityRole="alert" style={{ gap: 12, paddingVertical: 12 }}>
      <View style={styles.row}>
        <AlertCircle size={19} color={c.danger} />
        <Text style={{ color: c.danger, flex: 1, lineHeight: 21 }}>{error.message}</Text>
      </View>
      {retry && <Button secondary title="Try again" onPress={retry} />}
    </View>
  )
}
