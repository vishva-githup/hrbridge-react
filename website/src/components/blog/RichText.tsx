// Turns the tiny markup in blog text into React elements:
//   **bold**   and   [link text](https://url)
// Links to hrbridge.in become in-app links (no page reload).
import { Link } from 'react-router-dom'
import type { ReactNode } from 'react'

const LINK = /\[([^\]]+)\]\(([^)]+)\)/g
const BOLD = /\*\*([^*]+)\*\*/g

function bold(text: string, key: string): ReactNode[] {
  const out: ReactNode[] = []
  let last = 0
  for (const m of text.matchAll(BOLD)) {
    if (m.index > last) out.push(text.slice(last, m.index))
    out.push(<strong key={`${key}-b${m.index}`}>{m[1]}</strong>)
    last = m.index + m[0].length
  }
  if (last < text.length) out.push(text.slice(last))
  return out
}

export default function RichText({ text: raw }: { text: string }) {
  // **[text](url)** (bold link) -> [**text**](url), so the stars are never shown
  const text = raw.replace(/\*\*\[([^\]]+)\]\(([^)]+)\)\*\*/g, '[**$1**]($2)')
  const out: ReactNode[] = []
  let last = 0
  for (const m of text.matchAll(LINK)) {
    if (m.index > last) out.push(...bold(text.slice(last, m.index), `t${last}`))
    const href = m[2]
    const label = bold(m[1], `l${m.index}`)
    if (href.startsWith('https://hrbridge.in')) {
      out.push(<Link key={`a${m.index}`} to={href.replace('https://hrbridge.in', '') || '/'}>{label}</Link>)
    } else {
      out.push(<a key={`a${m.index}`} href={href} target="_blank" rel="noreferrer">{label}</a>)
    }
    last = m.index + m[0].length
  }
  if (last < text.length) out.push(...bold(text.slice(last), `t${last}`))
  return <>{out}</>
}
