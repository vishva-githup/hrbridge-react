// BLOG TEMPLATE (ignored by the site because the file name starts with "_").
// HOW TO ADD A BLOG:
//   Easiest:  npm run new:blog -- "Your Blog Title"
//   Manual:   copy this file, rename it (example: my-new-blog.ts), edit it.
// HOW TO REMOVE A BLOG: delete its file (or set draft: true).
import { defineBlog } from '../../helpers/defineBlog'
import cover from '../../assets/blog/placeholder-cover.jpg'

export default defineBlog({
  title: 'Blog Title Here',
  date: '2026-12-02', // YYYY-MM-DD. Newest blog is shown first.
  cover,
  content: `
First paragraph.

## Heading

- Bullet one
- Bullet two
`,
})
