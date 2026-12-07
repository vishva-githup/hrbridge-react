// Creates a new blog file (with today's date) ready to write.
// Usage:  npm run new:blog -- "Your Blog Title"
import fs from 'node:fs'
import path from 'node:path'

const title = process.argv.slice(2).join(' ').trim()
if (!title) {
  console.log('Please give a blog title.\nExample: npm run new:blog -- "How to Reduce Employee Attrition"')
  process.exit(1)
}

const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
const fileName = slug.split('-').slice(0, 6).join('-') // short file name
const file = path.join('src', 'data', 'blogs', `${fileName}.ts`)
if (fs.existsSync(file)) {
  console.log(`${file} already exists.`)
  process.exit(1)
}
const today = new Date().toISOString().slice(0, 10)
const safeTitle = title.replace(/\\/g, '\\\\').replace(/'/g, "\\'")

fs.writeFileSync(file, `// BLOG: ${title}
// To remove this blog, delete this file (or set draft: true).
import { defineBlog } from '../../helpers/defineBlog'
// 1) Put your cover image in src/assets/blog/ and change this line to its file name:
import cover from '../../assets/blog/placeholder-cover.jpg'
// 2) Extra images inside the article: import them here, add to "images" below, then use ![alt](name) in the text
// import team from '../../assets/blog/my-team-photo.jpg'

export default defineBlog({
  title: '${safeTitle}',
  date: '${today}',
  cover,
  // images: { team },
  // slug: '${slug}', // the page URL. Made from the title automatically.
  // excerpt: 'Short text shown on the blog list.', // automatic (first 15 words) if you skip it
  // metaDescription: 'One or two lines for Google.',
  content: \`
Write your first paragraph here. This is also used for the short preview on the blog list.

Second paragraph. Use **bold** for important words and [links](https://hrbridge.in/) when needed.

## First big heading

Paragraph under the heading.

- First bullet
- Second bullet

### Small heading

1. First numbered point
2. Second numbered point

## Conclusion

Finish with a short summary.
\`,
})
`)
console.log(`Created ${file}\n1) Replace the cover image import (src/assets/blog/)\n2) Write the article inside the content section\nThe blog list, post page, Recent Post and Previous/Next update by themselves.`)
