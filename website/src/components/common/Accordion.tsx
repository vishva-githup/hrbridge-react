// Reusable open/close list. Two looks:
//   variant="faq"  -> white bordered rows with a (+) icon, optionally in 2 columns
//   variant="blue" -> blue panel with numbered circles ("What working with HR Bridge looks like")
// Only ONE item is open at a time. The open/close slide is done in CSS.
import { useState } from 'react'
import Icon from './Icon'

interface Item { title: string; text: string }
interface Props { items: Item[]; variant?: 'faq' | 'blue'; columns?: 1 | 2; startOpen?: number | null }

export default function Accordion({ items, variant = 'faq', columns = 1, startOpen = 0 }: Props) {
  const [open, setOpen] = useState<number | null>(startOpen)
  const half = Math.ceil(items.length / columns)

  const renderItem = (item: Item, i: number) => {
    const isOpen = i === open
    return (
      <div key={item.title} className={`acc-item ${isOpen ? 'is-open' : ''}`}>
        <button type="button" className="acc-head" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : i)}>
          {variant === 'blue' && <span className="acc-num">{i + 1}</span>}
          <span className="acc-title">{item.title}</span>
          {variant === 'faq'
            ? <span className="acc-ico">{isOpen ? '✕' : '+'}</span>
            : <span className="acc-chev"><Icon name="chevron" size={16} /></span>}
        </button>
        {/* grid-template-rows 0fr -> 1fr gives a smooth height animation */}
        <div className="acc-panel"><div><p className="acc-body">{item.text}</p></div></div>
      </div>
    )
  }

  return (
    <div className={`accordion accordion-${variant} cols-${columns}`}>
      {Array.from({ length: columns }, (_, c) => (
        <div key={c} className="acc-col">
          {items.slice(c * half, (c + 1) * half).map((item, k) => renderItem(item, c * half + k))}
        </div>
      ))}
    </div>
  )
}
