// BLOG LOADER: reads EVERY file in this folder automatically (except files starting with "_" and this file).
//   Add a blog    -> create a new file here (or run: npm run new:blog -- "Blog Title")
//   Remove a blog -> delete its file (or set  draft: true  inside it)
// The blog list page, the single page, "Recent Post" and Previous/Next all update by themselves.
import type { BlogPost } from '../../types/blog'

const modules = import.meta.glob<BlogPost>(['./*.ts', '!./_*.ts', '!./index.ts'], { eager: true, import: 'default' })
const all = Object.values(modules)

// Safety check: two blogs must never share a URL
const seen = new Set<string>()
for (const p of all) {
  if (seen.has(p.slug)) console.warn(`[blogs] Duplicate blog slug: ${p.slug}. Each blog needs a unique slug/title.`)
  seen.add(p.slug)
}

// Hide drafts, newest first
export const blogPosts: BlogPost[] = all.filter((p) => !p.draft).sort((a, b) => b.date.localeCompare(a.date))

// How many posts the "Recent Post" sidebar shows (change this number if you want more or fewer)
export const RECENT_POSTS_LIMIT = 5
export const getRecentPosts = () => blogPosts.slice(0, RECENT_POSTS_LIMIT)

export const getPost = (slug: string) => blogPosts.find((p) => p.slug === slug)

// '2026-11-17' -> 'November 17, 2026'
export const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })
