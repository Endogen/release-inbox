import test from "node:test"
import assert from "node:assert/strict"
import type { Token, Tokens } from "marked"
import { markdownTokens } from "../src/markdown.ts"

const base = "https://github.com/acme/app/blob/main/"
const page = base + "README.md"

/** The visible result as compact text, one line for each block. */
function render(text: string, breaks = false) {
  return markdownTokens(text, { base, page, breaks }).map(block).join("\n")
}

function block(token: Token): string {
  if (token.type === "list")
    return token.items
      .map((item: Tokens.ListItem) => "- " + item.tokens.map(block).join("/"))
      .join("\n")
  if (token.type === "blockquote") return "> " + (token.tokens ?? []).map(block).join("/")
  if (token.type === "heading") return "#".repeat(token.depth) + " " + inline(token.tokens)
  if (token.type === "code") return "```" + token.text
  if (token.type === "hr") return "---"
  if (token.type === "table")
    return [token.header, ...token.rows]
      .map((row: Tokens.TableCell[]) => row.map((cell) => inline(cell.tokens)).join("|"))
      .join("\n")
  assert.ok(["paragraph", "text"].includes(token.type), token.type)
  return inline(token.tokens)
}

function inline(tokens: Token[] = []): string {
  return tokens
    .map((token) => {
      if (token.type === "text") return token.raw
      if (token.type === "br") return "⏎"
      if (token.type === "codespan") return "`" + token.text + "`"
      if (token.type === "escape") return token.text
      const wrap = { strong: ["*", "*"], em: ["_", "_"], del: ["~", "~"] }[token.type]
      if (wrap) return wrap[0] + inline(token.tokens) + wrap[1]
      assert.equal(token.type, "link")
      return `[${inline(token.tokens)}](${token.href})`
    })
    .join("")
}

test("shows pictures as links and joins wrapped lines, like GitHub does in files", () => {
  assert.equal(
    render(`Install games
straight from GitHub.

<picture>
  <source media="(prefers-color-scheme: dark)" type="image/webp" srcset="assets/dark.webp">
  <img src="assets/launcher.gif" alt="Home with
  games">
</picture>

- Run on hardware, including
  [Pi boards](https://acme.dev/pi/),
  [AYN](https://acme.dev/ayn/)`),
    `Install games straight from GitHub.
[Home with games](${base}assets/launcher.gif)
- Run on hardware, including [Pi boards](https://acme.dev/pi/), [AYN](https://acme.dev/ayn/)`
  )
})

test("keeps line breaks in release notes, like GitHub does", () => {
  assert.equal(render("one\ntwo", true), "one\ntwo")
  assert.equal(render("one\ntwo"), "one two")
  assert.equal(render("one  \ntwo"), "one⏎two")
})

test("turns common HTML into what it stands for", () => {
  assert.equal(
    render(
      'See <a href="docs/a.md">the <b>docs</b></a> &amp; press<br><kbd>Ctrl</kbd> <!-- no -->now'
    ),
    `See [the *docs*](${base}docs/a.md) &amp; press⏎\`Ctrl\` now`
  )
  assert.equal(render('<h1 align="center">App &amp; more</h1>\n\n<hr>'), "# App & more\n---")
  assert.equal(render("<ul><li>one<li>two <i>x</i></ul>"), "- one\n- two _x_")
  assert.equal(render("<pre>a\n  b</pre>"), "```a\n  b")
  assert.equal(render("<table><tr><th>A</th><th>B</th></tr><tr><td>1</td></tr></table>"), "A|B\n1|")
})

test("keeps Markdown inside HTML blocks", () => {
  assert.equal(
    render("<details>\n<summary>More</summary>\n\n## Title\n\n- one\n\n</details>\n\nafter"),
    "*More*\n## Title\n- one\nafter"
  )
  assert.equal(
    render('<p align="center">\n\n[![CI](ci.svg)](https://ci.dev/) ![Logo](logo.png)\n\n</p>'),
    `[CI](https://ci.dev/) [Logo](${base}logo.png)`
  )
})

test("leaves out active content and never makes links to anything but the web", () => {
  assert.equal(render("a<script>alert(1)</script>b <style>x{}</style>c"), "ab c")
  assert.equal(render('<iframe src="https://x.dev"></iframe>\n\n<!-- hidden\n\ntext -->'), "")
  const [paragraph] = markdownTokens("[x](javascript:alert(1))", {
    base,
    page,
  }) as Tokens.Paragraph[]
  assert.equal((paragraph.tokens[0] as Tokens.Link).href, "javascript:alert(1)")
})

test("points links to sections at the page", () => {
  assert.equal(render("[Setup](#setup)"), `[Setup](${page}#setup)`)
})

test("resolves links from the file, or from the repository after a leading slash", () => {
  const file = "https://github.com/acme/app/blob/main/packages/ui/README.md"
  const href = (text: string) => {
    const [paragraph] = markdownTokens(text, { base: file, page: file }) as Tokens.Paragraph[]
    return (paragraph.tokens[0] as Tokens.Link).href
  }
  assert.equal(
    href("[a](docs/a.md)"),
    "https://github.com/acme/app/blob/main/packages/ui/docs/a.md"
  )
  assert.equal(href("[a](/docs/a.md)"), base + "docs/a.md")
  assert.equal(href('<img src="/a.png">'), base + "a.png")
  assert.equal(href("[a](//acme.dev/x)"), "https://acme.dev/x")
})

test("resolves link definitions without showing them", () => {
  assert.equal(render("[Setup][s]\n\n[s]: docs/setup.md"), `[Setup](${base}docs/setup.md)`)
})

test("shows task lists and alerts", () => {
  assert.equal(render("- [x] done\n- [ ] open"), "- ☑ done\n- ☐ open")
  assert.equal(render("> [!WARNING]\n> Back up first."), "> *Warning*⏎Back up first.")
})

test("a named place in the text doesn't change what follows", () => {
  const rest = "\n\n## Usage\n\n- one\n- [two](b.md)\n\n|a|b|\n|-|-|\n|1|2|"
  const expected = `## Usage\n- one\n- [two](${base}b.md)\na|b\n1|2`
  assert.equal(render('<a name="usage"/>' + rest), expected)
  assert.equal(render('<a id="usage">' + rest), expected)
  assert.equal(render('<a name="x"/>see [docs](d.md)'), `see [docs](${base}d.md)`)
})

test("keeps the text after the name of a tag", () => {
  assert.equal(
    render("- Support <canvas> and <audio> elements\n- next"),
    "- Support and elements\n- next"
  )
  assert.equal(render("The <title> tag in *head*"), "The tag in _head_")
  assert.equal(render("a <svg><title>no</title></svg> b"), "a b")
  assert.equal(render("a <script>alert(1)"), "a")
})

test("shows character references as characters", () => {
  assert.equal(render("Use <code>&lt;Foo&gt; &amp; bar</code>"), "Use `<Foo> & bar`")
  assert.equal(render("<kbd>&uarr;</kbd> `&uarr;`"), "`↑` `&uarr;`")
  assert.equal(render("![a &amp; b](x.png)"), `[a & b](${base}x.png)`)
  assert.equal(render("<kbd>&amp;lt;</kbd>"), "`&lt;`")
})

test("a link around blocks stays one link", () => {
  assert.equal(
    render('<a href="https://x.dev">\n\n**![logo](a.png)** [more](b.md)\n\n</a>'),
    "[*logo* more](https://x.dev/)"
  )
})

test("keeps rows in order and all content of HTML lists", () => {
  assert.equal(
    render("<table><thead><tr><th>H</th></tr></thead><tr><td>1</td></tr></table>"),
    "H\n1"
  )
  assert.equal(render("<ul><li>a</li><ul><li>b</li></ul></ul>"), "- a/- b")
  assert.equal(render("<ul>\n\n- a\n- b\n\n</ul>"), "- a\n- b")
})

test("keeps blocks inside table cells as lines", () => {
  const cell = (content: string) => render(`<table><tr><td>\n\n${content}\n\n</td></tr></table>`)
  assert.equal(cell("> one\n>\n> two"), "one⏎two")
  assert.equal(cell("|a|b|\n|-|-|\n|1|2|"), "a · b⏎1 · 2")
})

test("copes with unclosed and stray tags", () => {
  assert.equal(render("<div><b>open\n\ntext"), "open\ntext")
  assert.equal(render("</div>\n\ntext</b> more"), "text more")
  assert.equal(render(""), "")
})

test("survives extreme nesting", () => {
  assert.equal(render("<div>".repeat(20000) + "text"), "text")
  assert.equal(render("<b>".repeat(20000) + "text").replaceAll("*", ""), "text")
  const quotes = "> ".repeat(20000) + "text"
  assert.equal(render(quotes), "```" + quotes)
})
