// TYPES for blog posts. Each post body is a list of "blocks" (paragraph, heading, list, image).
// Inside text you can write **bold** and [link text](https://url).
export type BlogBlock =
  | { type: 'p'; text: string }
  | { type: 'h2'; text: string }
  | { type: 'h3'; text: string }
  | { type: 'ul'; items: string[] }
  | { type: 'ol'; items: string[] }
  | { type: 'img'; src: string; alt: string }

export interface BlogPost {
  slug: string // the URL: /why-your-best-candidates-drop-out-before-joining
  title: string
  excerpt: string // short text on the blog list card
  author: string
  date: string // ISO date, e.g. 2026-11-17
  cover: string // featured image
  metaTitle: string
  metaDescription: string
  content: BlogBlock[]
  draft?: boolean
}
