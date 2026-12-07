// Draws a post's content blocks (headings, paragraphs, lists, images).
import type { BlogBlock } from '../../types/blog'
import RichText from './RichText'

export default function BlogBody({ blocks }: { blocks: BlogBlock[] }) {
  return (
    <div className="post-body">
      {blocks.map((b, i) => {
        switch (b.type) {
          case 'h2': return <h2 key={i}>{b.text}</h2>
          case 'h3': return <h3 key={i}>{b.text}</h3>
          case 'p': return <p key={i}><RichText text={b.text} /></p>
          case 'ul': return <ul key={i}>{b.items.map((t) => <li key={t}><RichText text={t} /></li>)}</ul>
          case 'ol': return <ol key={i}>{b.items.map((t) => <li key={t}><RichText text={t} /></li>)}</ol>
          case 'img': return <img key={i} className="post-img" src={b.src} alt={b.alt} loading="lazy" />
        }
      })}
    </div>
  )
}
