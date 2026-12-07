// Finds a job icon by name. Every SVG in src/assets/job-icons is picked up automatically.
//   jobIcon('Python-Developer')  ->  URL of  Python-Developer1.svg
const files = import.meta.glob('../assets/job-icons/*.svg', { eager: true, query: '?url', import: 'default' }) as Record<string, string>

export function jobIcon(name: string): string | undefined {
  return files[`../assets/job-icons/${name}1.svg`]
}
