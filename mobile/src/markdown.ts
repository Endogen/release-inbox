import { Parser } from "htmlparser2"
import { lexer, type Token, type Tokens } from "marked"
import { webLink } from "./client.ts"

export interface MarkdownSource {
  /** Base for relative links. */
  base: string
  /** The page that shows the same text, for links to its own sections. */
  page: string
  /** Keeps line breaks within paragraphs, like GitHub does outside of files. */
  breaks?: boolean
}

interface Element {
  tag: string
  attributes: Record<string, string>
  children: Child[]
}
/** HTML text is a string. Tokens are Markdown between the tags. */
type Child = Element | Token | string

const DROPPED = new Set(
  "audio canvas head iframe math noscript object script style svg template textarea title".split(
    " "
  )
)
/** Their content is never text. */
const CODE = new Set(["script", "style"])
const BLOCKS = new Set(
  (
    "address article aside blockquote center dd details div dl dt figcaption figure footer h1 h2 " +
    "h3 h4 h5 h6 header hr li main nav ol p pre section summary table tbody td tfoot th thead tr ul"
  ).split(" ")
)
/** Content of elements nested deeper than this belongs to the last one. */
const MAX_DEPTH = 40
const ALERT = /^\[!(note|tip|important|warning|caution)\][^\S\n]*\n?/i

/** The top directory of a repository in a link to one of its files. */
const REPOSITORY_ROOT = /^https?:\/\/[^/]+\/[^/]+\/[^/]+\/blob\/[^/]+\//

// Link definitions have a tag as well.
const isElement = (child: Child): child is Element =>
  typeof child === "object" && "attributes" in child
const elements = (children: Child[], ...tags: string[]) =>
  children.filter(isElement).filter(({ tag }) => tags.includes(tag))

/** Shows references such as ``&amp;``, which stay as they are in Markdown tokens. */
function decode(text: string) {
  return text.replace(/&#?\w+;/g, (reference) => {
    let result = ""
    new Parser({ ontext: (part) => void (result += part) }).end(reference)
    return result
  })
}

/** Markdown tokens without HTML: what it stands for becomes Markdown, the rest is left out. */
export function markdownTokens(text: string, source: MarkdownSource): Token[] {
  try {
    return new Converter(source).blocks(tree(lexer(text, { gfm: true })))
  } catch {
    // Extreme nesting exceeds the call stack.
    return [{ type: "code", raw: text, text }]
  }
}

/** Nests the tokens in the HTML elements around them. */
function tree(tokens: Token[]): Child[] {
  const root: Element = { tag: "", attributes: {}, children: [] }
  const open = [root]
  const add = (child: Child) => open[open.length - 1].children.push(child)
  const parser = new Parser({
    onopentag(tag, attributes) {
      const element = { tag, attributes, children: [] }
      const tooDeep = open.length > MAX_DEPTH
      if (!tooDeep) add(element)
      open.push(tooDeep ? open[open.length - 1] : element)
    },
    ontext: add,
    onclosetag(_tag, implied) {
      const element = open.pop()
      // Without an end tag, it is most likely the name of a tag in a sentence. That goes on.
      if (implied && element && DROPPED.has(element.tag) && !CODE.has(element.tag)) element.tag = ""
    },
  })
  for (const token of tokens) {
    if (token.type === "html") parser.write(token.raw)
    else add(token)
  }
  parser.end()
  return root.children
}

function plainText(children: Child[]): string {
  return children
    .map((child) => {
      if (typeof child === "string") return child
      if (isElement(child)) return child.tag === "br" ? "\n" : plainText(child.children)
      if (!("text" in child)) return child.raw
      // Other text, such as code, has no references.
      return child.type === "text" && !child.tokens ? decode(child.text) : String(child.text)
    })
    .join("")
}

function text(raw: string): Tokens.Text {
  return { type: "text", raw, text: raw, escaped: true }
}

/** Drops the space HTML ignores, at the ends and next to other space. */
function tidy(tokens: Token[]) {
  const result: Token[] = []
  for (const token of tokens) {
    const last = result.at(-1)
    const atStart = !last || last.type === "br" || (last.type === "text" && /\s$/.test(last.raw))
    if (token.type === "br" && !last) continue
    if (token.type !== "text" || !atStart) result.push(token)
    else if (token.raw.trim()) result.push({ ...token, raw: token.raw.trimStart() })
  }
  while (result.length) {
    const last = result[result.length - 1]
    if (last.type === "text" && last.raw.trim()) {
      result[result.length - 1] = { ...last, raw: last.raw.trimEnd() }
      break
    }
    if (last.type !== "text" && last.type !== "br") break
    result.pop()
  }
  return result
}

class Converter {
  private readonly source: MarkdownSource

  constructor(source: MarkdownSource) {
    this.source = source
  }

  /** ``run`` is the kind of block that holds loose text. List items need "text". */
  blocks(children: Child[], run: "paragraph" | "text" = "paragraph"): Token[] {
    const result: Token[] = []
    let loose: Child[] = []
    const flush = () => {
      const tokens = tidy(this.inline(loose))
      if (tokens.length) result.push(this.container(run, tokens))
      loose = []
    }
    for (const child of children) {
      if (typeof child === "string" || (isElement(child) && !this.isBlock(child))) {
        loose.push(child)
        continue
      }
      flush()
      result.push(...(isElement(child) ? this.element(child, run) : this.block(child, run)))
    }
    flush()
    return result
  }

  private isBlock({ tag, attributes, children }: Element): boolean {
    if (BLOCKS.has(tag)) return true
    // A link stays one link, whatever it contains. Without an address, it only names a place.
    if ((tag === "a" && attributes.href) || DROPPED.has(tag)) return false
    return children.some((child) =>
      isElement(child) ? this.isBlock(child) : typeof child !== "string" && isBlockToken(child)
    )
  }

  private container(type: string, tokens: Token[], more: object = {}): Token {
    // The renderer takes the text instead of the tokens if there is only one.
    const only = tokens.length === 1 && tokens[0].type === "text" ? tokens[0].raw : null
    return { type, raw: "", text: only ?? plainText(tokens), tokens, ...more }
  }

  private element({ tag, attributes, children }: Element, run: "paragraph" | "text"): Token[] {
    if (/^h[1-6]$/.test(tag)) {
      const tokens = tidy(this.inline(children))
      return tokens.length ? [this.container("heading", tokens, { depth: Number(tag[1]) })] : []
    }
    switch (tag) {
      case "hr":
        return [{ type: "hr", raw: "" }]
      case "pre":
        return [{ type: "code", raw: "", text: plainText(children).replace(/^\n|\n$/g, "") }]
      case "blockquote":
        return [{ type: "blockquote", raw: "", text: "", tokens: this.blocks(children) }]
      case "ul":
      case "ol": {
        if (!elements(children, "li").length) return this.blocks(children, run)
        const items = listItems(children).map((item) => ({
          type: "list_item",
          tokens: this.blocks(item, "text"),
        }))
        const start = tag === "ol" ? Number.parseInt(attributes.start, 10) || 1 : ""
        return [{ type: "list", raw: "", ordered: tag === "ol", start, items }]
      }
      case "table":
        return this.table(children)
      case "summary": {
        const content = this.blocks(children, run)
        return content.map((token) =>
          token.type === run
            ? this.container(run, [this.container("strong", token.tokens ?? [])])
            : token
        )
      }
      default:
        return this.blocks(children, run)
    }
  }

  private table(children: Child[]): Token[] {
    const rows = elements(children, "tr", "thead", "tbody", "tfoot")
      .flatMap((part) => (part.tag === "tr" ? [part] : elements(part.children, "tr")))
      .map((row) =>
        elements(row.children, "th", "td").map((cell) => ({
          tokens: tidy(this.inline(cell.children)),
        }))
      )
      .filter((row) => row.length)
    const columns = Math.max(0, ...rows.map((row) => row.length))
    const [header, ...rest] = rows.map((row) => [
      ...row,
      ...Array.from({ length: columns - row.length }, () => ({ tokens: [] as Token[] })),
    ])
    return header ? [{ type: "table", raw: "", align: [], header, rows: rest }] : []
  }

  private block(token: Token, run: "paragraph" | "text"): Token[] {
    switch (token.type) {
      case "space":
      case "def":
      case "checkbox":
        return []
      case "text":
      case "paragraph": {
        const tokens = tidy(this.inline(tree(token.tokens ?? [text(token.raw)])))
        const type = token.type === "text" ? run : "paragraph"
        return tokens.length ? [this.container(type, tokens)] : []
      }
      case "heading": {
        const tokens = tidy(this.inline(tree(token.tokens ?? [])))
        return tokens.length ? [this.container("heading", tokens, { depth: token.depth })] : []
      }
      case "blockquote":
        return [{ ...token, tokens: this.blocks(tree(withAlert(token.tokens ?? []))) }]
      case "list":
        return [{ ...token, items: token.items.map((item: Tokens.ListItem) => this.item(item)) }]
      case "table": {
        const cell = ({ tokens }: Tokens.TableCell) => ({ tokens: tidy(this.inline(tree(tokens))) })
        const { header, rows } = token as Tokens.Table
        return [{ ...token, header: header.map(cell), rows: rows.map((row) => row.map(cell)) }]
      }
      default:
        return [token]
    }
  }

  private item(item: Tokens.ListItem) {
    const tokens = this.blocks(tree(item.tokens), "text")
    if (!item.task) return { ...item, tokens }
    const box = text(item.checked ? "☑ " : "☐ ")
    const [first, ...rest] = tokens
    return first?.type === "text" || first?.type === "paragraph"
      ? { ...item, tokens: [this.container(first.type, [box, ...(first.tokens ?? [])]), ...rest] }
      : { ...item, tokens: [this.container("text", [box]), ...tokens] }
  }

  private inline(children: Child[], inLink = false): Token[] {
    const result: Token[] = []
    for (const child of children) {
      if (typeof child === "string") {
        if (child) result.push(text(child.replace(/\s+/g, " ")))
      } else if (isElement(child)) {
        result.push(...this.inlineElement(child, inLink))
      } else if (isBlockToken(child)) {
        const tokens = this.blocks([child]).flatMap(flatten)
        result.push(...lineBreak(result), ...(inLink ? withoutLinks(tokens) : tokens))
      } else {
        result.push(...this.inlineToken(child, inLink))
      }
    }
    return result
  }

  private inlineElement({ tag, attributes, children }: Element, inLink: boolean): Token[] {
    if (DROPPED.has(tag)) return []
    const nested = (type: string) => {
      const tokens = this.inline(children, inLink)
      return tokens.length ? [this.container(type, tokens)] : []
    }
    switch (tag) {
      case "br":
        return [{ type: "br", raw: "\n" }]
      case "img":
        return this.image(attributes.src, attributes.alt, inLink)
      case "video":
        return attributes.src ? this.link(attributes.src, [text("Play video")], inLink) : []
      case "a":
        return this.link(
          attributes.href,
          this.inline(children, inLink || !!attributes.href),
          inLink
        )
      case "b":
      case "strong":
        return nested("strong")
      case "i":
      case "em":
        return nested("em")
      case "del":
      case "s":
      case "strike":
        return nested("del")
      case "code":
      case "kbd":
      case "samp":
      case "tt": {
        const code = plainText(children).replace(/\s+/g, " ").trim()
        return code ? [{ type: "codespan", raw: code, text: code }] : []
      }
      default: {
        const tokens = this.inline(children, inLink)
        return BLOCKS.has(tag) && tokens.length ? [...tokens, { type: "br", raw: "\n" }] : tokens
      }
    }
  }

  private inlineToken(token: Token, inLink: boolean): Token[] {
    switch (token.type) {
      case "image":
        return this.image(token.href, decode(token.text), inLink)
      case "link":
        return this.link(token.href, this.inline(tree(token.tokens ?? []), true), inLink)
      case "strong":
      case "em":
      case "del":
        return [this.container(token.type, this.inline(tree(token.tokens ?? []), inLink))]
      case "text":
        return [
          {
            ...token,
            raw: this.source.breaks ? token.raw : token.raw.replace(/\n/g, " "),
            // Set after ``<code>`` or ``<kbd>``, although references still count there.
            escaped: false,
          },
        ]
      default:
        return [token]
    }
  }

  /** Images load from hosts the author picks, so the reader opens them. */
  private image(source: string | undefined, alt: string | undefined, inLink: boolean): Token[] {
    const label = alt?.replace(/\s+/g, " ").trim()
    if (inLink) return [text(label || "Image")]
    return source ? this.link(source, [text(label || "View image")], inLink) : []
  }

  private link(href: string | undefined, children: Token[], inLink: boolean): Token[] {
    const tokens = tidy(children)
    if (!tokens.length) return []
    if (!href || inLink) return tokens
    const { base, page } = this.source
    // Like on GitHub, a leading slash means the repository.
    const root = /^\/(?!\/)/.test(href) && REPOSITORY_ROOT.exec(base)?.[0]
    return [
      this.container("link", tokens, {
        href: webLink(root ? href.slice(1) : href, root || (href[0] === "#" ? page : base)) ?? href,
      }),
    ]
  }
}

const isBlockToken = (token: Token) =>
  ["blockquote", "code", "heading", "hr", "list", "paragraph", "space", "table"].includes(
    token.type
  )

const lineBreak = (before: Token[]): Token[] => (before.length ? [{ type: "br", raw: "\n" }] : [])

/** The inline content of a block, for places that can't hold blocks. */
function flatten(token: Token): Token[] {
  if (token.type === "code") return [{ type: "codespan", raw: token.raw, text: token.text }]
  if (token.type === "list")
    return token.items.flatMap((item: Tokens.ListItem) => [
      text("• "),
      ...item.tokens.flatMap(flatten),
      { type: "br", raw: "\n" },
    ])
  if (token.type === "blockquote")
    return (token.tokens ?? []).flatMap((child) => [...flatten(child), { type: "br", raw: "\n" }])
  if (token.type === "table")
    return [token.header, ...token.rows].flatMap((row: Tokens.TableCell[]) => [
      ...row.flatMap(({ tokens }, index) => (index ? [text(" · "), ...tokens] : tokens)),
      { type: "br", raw: "\n" },
    ])
  return ("tokens" in token && token.tokens) || []
}

/** A link can't contain others. */
function withoutLinks(tokens: Token[]): Token[] {
  return tokens.flatMap((token) => {
    if (!("tokens" in token) || !token.tokens) return [token]
    const children = withoutLinks(token.tokens)
    return token.type === "link" ? children : [{ ...token, tokens: children }]
  })
}

/** The content of each list item. What is between two items belongs to the first. */
function listItems(children: Child[]) {
  const items: Child[][] = []
  for (const child of children) {
    if (isElement(child) && child.tag === "li") items.push([...child.children])
    else if (typeof child !== "string" || child.trim()) {
      if (items.length) items[items.length - 1].push(child)
      else items.push([child])
    }
  }
  return items
}

/** Names the kind of a GitHub alert, such as ``> [!NOTE]``. */
function withAlert(tokens: Token[]): Token[] {
  const [first, ...rest] = tokens
  if (first?.type !== "paragraph" || first.tokens?.[0]?.type !== "text") return tokens
  const [start, ...others] = first.tokens
  const kind = ALERT.exec(start.raw)
  if (!kind) return tokens
  const name = kind[1][0].toUpperCase() + kind[1].slice(1).toLowerCase()
  const title: Token = { type: "strong", raw: name, text: name, tokens: [text(name)] }
  const content = { ...start, raw: start.raw.slice(kind[0].length) }
  return [{ ...first, tokens: [title, { type: "br", raw: "\n" }, content, ...others] }, ...rest]
}
