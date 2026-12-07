// JOB LOADER: reads EVERY file in this folder automatically (except files starting with "_" and this file).
//   Add a job    -> create a new file here (or run: npm run new:job -- "Job Title")
//   Remove a job -> delete its file (or set  active: false  inside it)
import type { Job } from '../../types/job'

const modules = import.meta.glob<Job>(['./*.ts', '!./_*.ts', '!./index.ts'], { eager: true, import: 'default' })
const all = Object.values(modules)

// Safety check: two jobs must never share a code
const seen = new Set<string>()
for (const j of all) {
  if (seen.has(j.code)) console.warn(`[jobs] Duplicate job code: ${j.code}. Each job needs a unique code.`)
  seen.add(j.code)
}

// If two jobs have the same title (same slug), add the code so every URL stays unique
const slugCount = new Map<string, number>()
for (const j of all) slugCount.set(j.slug, (slugCount.get(j.slug) ?? 0) + 1)

// Hide inactive jobs, newest first
export const jobs: Job[] = all
  .map((j) => ((slugCount.get(j.slug) ?? 0) > 1 ? { ...j, slug: `${j.slug}-${j.code.toLowerCase().replace(/[^a-z0-9]+/g, '-')}` } : j))
  .filter((j) => j.active !== false)
  .sort((a, b) => b.postedDate.localeCompare(a.postedDate) || a.code.localeCompare(b.code))
