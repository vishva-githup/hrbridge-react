// SINGLE BLOG page  ->  /why-your-best-candidates-drop-out-before-joining  (same URLs as the live site)
// LEFT: author + date, cover image, article, Previous/Next.   RIGHT: "Recent Post" sidebar (max 5).
// BOTTOM: "Leave a Comment" form.  Unknown slugs show the 404 page.
import { Link, useParams } from 'react-router-dom'
import BlogBody from '../components/blog/BlogBody'
import CommentForm from '../components/blog/CommentForm'
import { blogPosts, formatDate, getPost, getRecentPosts } from '../data/blogs'
import { usePageMeta } from '../hooks/usePageMeta'
import NotFoundPage from './NotFoundPage'

export default function BlogPostPage() {
  const { slug = '' } = useParams()
  const post = getPost(slug)
  usePageMeta(post?.metaTitle ?? 'Page not found - HR Bridge', post?.metaDescription)

  if (!post) return <NotFoundPage />

  const index = blogPosts.findIndex((p) => p.slug === post.slug)
  const newer = blogPosts[index - 1] // "Next"     (posts are newest first)
  const older = blogPosts[index + 1] // "Previous"

  return (
    <main className="post-page">
      <div className="container post-layout">
        {/* ---------- LEFT: the article ---------- */}
        <article className="post-main">
          {/* the live site shows no visible title; we keep it hidden for Google + screen readers */}
          <h1 className="sr-only">{post.title}</h1>
          <p className="post-meta">By <span>{post.author}</span> / {formatDate(post.date)}</p>
          <img className="post-cover" src={post.cover} alt={post.title} />
          <BlogBody blocks={post.content} />

          <nav className="post-nav" aria-label="Post navigation">
            {older && <Link to={`/${older.slug}`} className="prev"><small>← Previous</small>{older.title}</Link>}
            {newer && <Link to={`/${newer.slug}`} className="next"><small>Next →</small>{newer.title}</Link>}
          </nav>
        </article>

        {/* ---------- RIGHT: Recent Post (max 5, newest first) ---------- */}
        <aside className="post-side">
          <h2 className="recent-h">Recent Post</h2>
          <div className="recent-card">
            {getRecentPosts().map((p) => (
              <article key={p.slug} className="recent-item">
                <Link to={`/${p.slug}`} className="recent-thumb"><img src={p.cover} alt="" loading="lazy" /></Link>
                <h3><Link to={`/${p.slug}`}>{p.title}</Link></h3>
                <p className="recent-meta">{p.author}<i>·</i>{formatDate(p.date)}</p>
                <p className="recent-excerpt">{p.excerpt}</p>
                <Link to={`/${p.slug}`} className="recent-btn">Read More →</Link>
              </article>
            ))}
          </div>
        </aside>
      </div>

      <div className="container"><CommentForm /></div>
    </main>
  )
}
