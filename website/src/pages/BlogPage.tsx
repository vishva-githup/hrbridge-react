// BLOG LIST page  ->  /blog   (the "BLOGS" heading + a card for each post)
import { Link } from 'react-router-dom'
import Reveal from '../components/common/Reveal'
import { blogPosts } from '../data/blogs'
import { usePageMeta } from '../hooks/usePageMeta'

export default function BlogPage() {
  usePageMeta('Blog - HR Bridge', 'Hiring insights, startup recruitment tips and HR guidance from HR Bridge.')

  return (
    <main className="blog-page">
      <div className="container">
        <h1 className="heading blog-title">Blogs</h1>
        <div className="blog-grid">
          {blogPosts.map((post, i) => (
            <Reveal key={post.slug} as="article" className="blog-card" delay={i * 120}>
              <Link to={`/${post.slug}`} className="blog-thumb" aria-label={post.title}>
                <img src={post.cover} alt={post.title} loading="lazy" />
              </Link>
              <h2><Link to={`/${post.slug}`}>{post.title}</Link></h2>
              <p>{post.excerpt}</p>
              <Link to={`/${post.slug}`} className="read-more">Read more</Link>
            </Reveal>
          ))}
        </div>
      </div>
    </main>
  )
}
