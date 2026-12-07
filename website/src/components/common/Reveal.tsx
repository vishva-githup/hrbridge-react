// Wrap anything in <Reveal> to make it fade-and-slide-up when scrolled into view.
// <Reveal delay={150}>...</Reveal>  (delay in ms, for staggered cards)
import type { CSSProperties, ElementType, ReactNode } from 'react'
import { useReveal } from '../../hooks/useReveal'

interface Props {
  children: ReactNode
  as?: ElementType
  className?: string
  delay?: number
  direction?: 'up' | 'left' | 'right'
}

export default function Reveal({ children, as: Tag = 'div', className = '', delay = 0, direction = 'up' }: Props) {
  const { ref, visible } = useReveal<HTMLElement>()
  return (
    <Tag ref={ref} className={`reveal reveal-${direction} ${visible ? 'is-visible' : ''} ${className}`}
      style={{ transitionDelay: `${delay}ms` } as CSSProperties}>
      {children}
    </Tag>
  )
}
