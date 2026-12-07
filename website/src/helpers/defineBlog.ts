// defineBlog(): turns the SHORT info in a blog file into a full BlogPost.
// You write the article as simple text (see markdown.ts). Excerpt, slug and meta tags are made automatically.
import type { BlogBlock, BlogPost } from '../types/blog'
import { parseMarkdown, stripMarkup } from './markdown'

export interface BlogInput {
  title: string
  date: string // 'YYYY-MM-DD'. Newest date is shown first.
  cover: string // imported image, e.g.  import cover from '../../assets/blog/my-cover.jpg'
  content: string // the article text (markdown-like)
  // ---------- optional ----------
  slug?: string // the page URL. Default: made from the title
  author?: string // default 'HRBridge'
  images?: Record<string, string> // images used inside the text:  images: { team }  then  ![alt](team)
  excerpt?: string // short text on the blog list. Default: first 15 words of the article
  metaTitle?: string // browser tab / Google title. Default: the title
  metaDescription?: string // Google description. Default: start of the article
  draft?: boolean // true = hidden from the site
}

const slugify = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

export function defineBlog(input: BlogInput): BlogPost {
  const content = parseMarkdown(input.content, input.images)
  const first = content.find((b): b is Extract<BlogBlock, { type: 'p' }> => b.type === 'p')
  const firstPara = stripMarkup(first?.text ?? '')
  const words = firstPara.split(/\s+/).filter(Boolean)
  const autoExcerpt = words.length > 15 ? `${words.slice(0, 15).join(' ')}…` : firstPara

  return {
    slug: input.slug ?? slugify(input.title),
    title: input.title,
    excerpt: input.excerpt ?? autoExcerpt,
    author: input.author ?? 'HRBridge',
    date: input.date,
    cover: input.cover,
    metaTitle: input.metaTitle ?? input.title,
    metaDescription: input.metaDescription ?? firstPara.slice(0, 155),
    draft: input.draft,
    content,
  }
}
