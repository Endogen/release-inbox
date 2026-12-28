import { useMemo, type ReactNode } from "react"
import { Text, View, type TextStyle } from "react-native"
import { Renderer, useMarkdown } from "react-native-marked"
import { webLink } from "./client"
import { openLink, styles, useColors } from "./ui"

// Markdown is supplied by repository authors. Only hand off web links, and
// let the reader choose whether to load images from external hosts.
class NotesRenderer extends Renderer {
  constructor(
    private readonly base: string,
    private readonly linkColor: string
  ) {
    super()
  }
  link(children: string | ReactNode[], href: string, style?: TextStyle) {
    const url = webLink(href, this.base)
    return url ? (
      <Text
        key={this.getKey()}
        accessibilityRole="link"
        style={[{ color: this.linkColor, textDecorationLine: "underline" }, style]}
        onPress={() => openLink(url)}
      >
        {children}
      </Text>
    ) : (
      this.text(children)
    )
  }
  image(uri: string, alt?: string) {
    return this.link(alt || "View image", uri)
  }
  linkImage(href: string, _image: string, alt?: string) {
    return this.link(alt || "View image", href)
  }
}

export function Notes({ body, base }: { body: string | null; base: string }) {
  const c = useColors()
  const options = useMemo(
    () => ({
      baseUrl: base,
      renderer: new NotesRenderer(base, c.accent),
      theme: { colors: { code: c.fill, text: c.ink, link: c.accent, border: c.border } },
      styles: {
        text: styles.body,
        h1: { fontSize: 24, lineHeight: 31 },
        h2: { fontSize: 21, lineHeight: 28 },
        h3: { fontSize: 18, lineHeight: 25 },
      },
    }),
    [base, c]
  )
  const content = useMarkdown(body || "", options)
  return body ? <View>{content}</View> : <Text style={{ color: c.muted }}>No release notes.</Text>
}
