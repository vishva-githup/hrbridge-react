// ROUTES: which URL shows which page.
import { Route, Routes } from 'react-router-dom'
import Layout from './components/layout/Layout'
import HomePage from './pages/HomePage'
import JobsPage from './pages/JobsPage'
import JobDetailPage from './pages/JobDetailPage'
import NotFoundPage from './pages/NotFoundPage'
import SimplePage from './pages/SimplePage'
import BlogPage from './pages/BlogPage'
import BlogPostPage from './pages/BlogPostPage'
import TermsConditionsPage from './pages/TermsConditionsPage'

export default function App() {
  return (
    <Routes>
      {/* Layout = Header + Footer wrapper. Pages render inside it. */}
      <Route element={<Layout />}>
        <Route path="/" element={<HomePage />} />
        <Route path="/current-openings" element={<JobsPage />} />
        {/* ":slug" is a variable part, e.g. /current-openings/sales-executive-1001 */}
        <Route path="/current-openings/:slug" element={<JobDetailPage />} />
        <Route path="/blog" element={<BlogPage />} />
        <Route path="/terms-conditions-and-privacy-policy" element={<SimplePage title="Terms & Conditions" />} />
        {/* Blog posts live at the site root, like hrbridge.in/<post-name>. Keep this AFTER the other routes. */}
        <Route path="/:slug" element={<BlogPostPage />} />
        <Route path="/terms-conditions" element={<TermsConditionsPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  )
}
