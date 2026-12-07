import { Link } from 'react-router-dom'

export default function NotFoundPage() {
  return (
    <main className="container center">
      <h1 className="page-title">404 – Page not found</h1>
      <Link to="/" className="btn btn-inline">Go home</Link>
    </main>
  )
}
