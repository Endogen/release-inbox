import { isValidElement, useMemo, type ReactNode } from "react"
import { Platform, StyleSheet, Text, View, type TextStyle, type ViewStyle } from "react-native"
import { Renderer } from "react-native-marked"
import Parser from "react-native-marked/dist/module/lib/Parser"
import getStyles from "react-native-marked/dist/module/theme/styles"
import { webLink } from "./client"
import { markdownTokens, type MarkdownSource } from "./markdown"
import { openLink, styles, useColors } from "./ui"

const monospace = {
  fontFamily: Platform.OS === "ios" ? "Menlo" : "monospace",
  fontStyle: "normal",
  fontWeight: "400",
  fontSize: 14,
} as const

// Markdown is supplied by repository authors, so only web links are handed off.
class NotesRenderer extends Renderer {
  private readonly linkColor: string

  constructor(linkColor: string) {
    super()
    this.linkColor = linkColor
  }
  link(children: string | ReactNode[], href: string, style?: TextStyle) {
    const url = webLink(href)
    return url ? (
      <Text
        key={this.getKey()}
        accessibilityRole="link"
        style={[style, { color: this.linkColor, textDecorationLine: "underline" }]}
        onPress={() => openLink(url)}
      >
        {children}
      </Text>
    ) : (
      this.text(children)
    )
  }
  table(
    header: ReactNode[][],
    rows: ReactNode[][][],
    table?: ViewStyle,
    row?: ViewStyle,
    cell?: ViewStyle
  ) {
    const wrap = (cells: ReactNode[][]) => cells.map((parts) => this.oneText(parts))
    return super.table(wrap(header), rows.map(wrap), table, row, cell)
  }
  /** Separate texts would each start a new line. */
  private oneText(parts: ReactNode[]) {
    if (parts.length < 2) return parts
    const [first] = parts
    const style = isValidElement<{ style?: TextStyle }>(first)
      ? StyleSheet.flatten(first.props.style)
      : undefined
    return [this.text(parts, { textAlign: style?.textAlign })]
  }
}

export function Notes({
  body,
  base,
  page,
  breaks,
  empty = "No release notes.",
}: MarkdownSource & { body: string | null; empty?: string }) {
  const c = useColors()
  const content = useMemo(() => {
    const parser = new Parser({
      renderer: new NotesRenderer(c.accent),
      styles: getStyles(
        {
          text: styles.body,
          li: styles.body,
          strong: styles.body,
          em: styles.body,
          strikethrough: styles.body,
          link: { ...styles.body, fontStyle: "normal" },
          codespan: monospace,
          codeText: { ...monospace, lineHeight: 20 },
          code: { borderRadius: 10, marginVertical: 8 },
          h1: { fontSize: 24, lineHeight: 31 },
          h2: { fontSize: 21, lineHeight: 28 },
          h3: { fontSize: 18, lineHeight: 25 },
          h4: { fontSize: 17, lineHeight: 24 },
        },
        "light",
        { colors: { code: c.fill, text: c.ink, link: c.accent, border: c.border } }
      ),
    })
    return parser.parse(markdownTokens(body ?? "", { base, page, breaks }))
  }, [body, base, page, breaks, c])
  if (!content.length) return <Text style={{ color: c.muted }}>{empty}</Text>
  return <View>{content}</View>
}
