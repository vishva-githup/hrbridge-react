// Placeholder for pages that exist in the menu but are not built yet (Blog, Terms).
export default function SimplePage({ title }: { title: string }) {
  return (
    <main className="container simple-page">
      <h1 className="page-title">{title}</h1>
      <p>This page is coming soon. Build it the same way as the other pages: a file in <code>src/pages</code> and one line in <code>App.tsx</code>.</p>
    </main>
  )
}
