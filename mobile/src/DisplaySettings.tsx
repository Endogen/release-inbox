import { Pressable, Switch, Text, View } from "react-native"
import { useDisplay } from "./DisplayProvider"
import { Group, styles, useColors } from "./ui"

export function Toggle({
  title,
  description,
  value,
  disabled,
  change,
}: {
  title: string
  description?: string
  value: boolean
  disabled?: boolean
  change: (enabled: boolean) => void
}) {
  const c = useColors()
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityState={{ checked: value, disabled }}
      disabled={disabled}
      onPress={() => change(!value)}
      style={[styles.row, { paddingHorizontal: 16, paddingVertical: 12 }]}
    >
      <View style={{ flex: 1, gap: 3 }}>
        <Text style={{ color: c.ink, fontSize: 16, fontWeight: "500" }}>{title}</Text>
        {description && <Text style={[styles.caption, { color: c.muted }]}>{description}</Text>}
      </View>
      <Switch
        accessible={false}
        value={value}
        disabled={disabled}
        onValueChange={change}
        trackColor={{ true: c.accent, false: c.muted }}
        thumbColor={value ? "#fff" : c.fill}
      />
    </Pressable>
  )
}

function Choice<T extends string>({
  title,
  options,
  value,
  select,
}: {
  title: string
  options: readonly (readonly [T, string])[]
  value: T
  select: (value: T) => void
}) {
  const c = useColors()
  return (
    <View style={{ padding: 14, gap: 10 }}>
      <Text style={{ color: c.ink, fontWeight: "500", fontSize: 16 }}>{title}</Text>
      <View
        accessibilityRole="radiogroup"
        style={{ flexDirection: "row", backgroundColor: c.fill, padding: 3, borderRadius: 14 }}
      >
        {options.map(([id, label]) => (
          <Pressable
            key={id}
            accessibilityRole="radio"
            accessibilityState={{ checked: id === value }}
            onPress={() => select(id)}
            style={{
              flex: 1,
              justifyContent: "center",
              minHeight: 44,
              borderRadius: 11,
              backgroundColor: id === value ? c.card : "transparent",
            }}
          >
            <Text
              style={{
                color: id === value ? c.accent : c.muted,
                textAlign: "center",
                fontWeight: "600",
              }}
            >
              {label}
            </Text>
          </Pressable>
        ))}
      </View>
    </View>
  )
}

export function DisplaySettings() {
  const c = useColors()
  const { settings, update } = useDisplay()
  return (
    <>
      <Text style={[styles.label, { color: c.muted }]}>Display on this device</Text>
      <Group>
        <Choice
          title="Theme"
          options={[
            ["system", "System"],
            ["light", "Light"],
            ["dark", "Dark"],
          ]}
          value={settings.theme}
          select={(theme) => update({ theme })}
        />
        <Toggle title="Star counts" value={settings.stars} change={(stars) => update({ stars })} />
        <Toggle
          title="Compact list"
          value={settings.compactList}
          change={(compactList) => update({ compactList })}
        />
        <Choice
          title="Dates"
          options={[
            ["relative", "3h ago"],
            ["absolute", "Oct 7"],
          ]}
          value={settings.dates}
          select={(dates) => update({ dates })}
        />
        <Choice
          title="Open releases on"
          options={[
            ["notes", "Notes"],
            ["changes", "What’s new"],
            ["readme", "README"],
          ]}
          value={settings.openOn}
          select={(openOn) => update({ openOn })}
        />
      </Group>
    </>
  )
}
