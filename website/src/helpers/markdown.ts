// A TINY "markdown" reader so blogs can be written as plain text.
// Supported:
//   ## Heading          -> big heading
//   ### Sub heading     -> small heading
//   - bullet            -> bullet list
//   1. numbered         -> numbered list
//   ![alt text](key)    -> image (key = a name from the "images" list of the blog file)
//   **bold**  [link](https://...)   inside any text
//   a blank line starts a new paragraph
import type { BlogBlock } from '../types/blog'

export function parseMarkdown(md: string, images: Record<string, string> = {}): BlogBlock[] {
  const blocks: BlogBlock[] = []
  const para: string[] = []
  const open: { list: { type: 'ul' | 'ol'; items: string[] } | null } = { list: null }

  const flushPara = () => {
    if (para.length) blocks.push({ type: 'p', text: para.join(' ') })
    para.length = 0
  }
  const flushList = () => {
    if (open.list) blocks.push(open.list)
    open.list = null
  }
  const addItem = (type: 'ul' | 'ol', text: string) => {
    flushPara()
    if (open.list?.type !== type) {
      flushList()
      open.list = { type, items: [] }
    }
    open.list!.items.push(text)
  }

  for (const raw of md.replace(/\r/g, '').split('\n')) {
    const line = raw.trim()
    let m: RegExpMatchArray | null
    if (!line) { flushPara(); flushList() }
    else if ((m = line.match(/^(#{2,3})\s+(.*)$/))) {
      flushPara(); flushList()
      blocks.push({ type: m[1].length === 2 ? 'h2' : 'h3', text: m[2] })
    } else if ((m = line.match(/^!\[([^\]]*)\]\(([^)]+)\)$/))) {
      flushPara(); flushList()
      blocks.push({ type: 'img', alt: m[1], src: images[m[2]] ?? m[2] })
    } else if ((m = line.match(/^[-*]\s+(.*)$/))) addItem('ul', m[1])
    else if ((m = line.match(/^\d+\.\s+(.*)$/))) addItem('ol', m[1])
    else { flushList(); para.push(line) }
  }
  flushPara(); flushList()
  return blocks
}

// Remove **bold** and [link](url) marks -> plain text (used for excerpts / meta description)
export const stripMarkup = (t: string) => t.replace(/\*\*/g, '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
