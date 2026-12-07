// SERVICE LAYER: all "data fetching" lives here, in ONE place.
// In WordPress this was PHP + AJAX (hrbridge_jobs_query + admin-ajax.php).
// Now it is plain TypeScript functions over mock data.
// To use a real backend later, only change the code INSIDE these functions
// (e.g. use fetch('/api/jobs')). Components do not need to change.
import { categories } from '../data/categories'
import { jobs } from '../data/jobs/index'
import type { Job, JobFilters, JobsResult } from '../types/job'

export const PAGE_SIZE = 12 // same as the WordPress plugin (12 jobs per page, then "Load More")

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms)) // fake network delay
const has = (text: string, search: string) => text.toLowerCase().includes(search.trim().toLowerCase())

// Same rules as hrbridge_jobs_query() in the PHP plugin
function matches(job: Job, f: JobFilters): boolean {
  // keyword searches job title OR job code
  if (f.keyword && !has(job.title, f.keyword) && !has(job.code, f.keyword)) return false
  if (f.category && job.category !== f.category) return false
  if (f.skill && !job.skills.some((s) => has(s, f.skill))) return false
  if (f.location && !has(job.location, f.location)) return false
  if (f.jobType === 'full-time' && job.jobType !== 'Full-Time') return false
  if (f.jobType === 'part-time' && job.jobType !== 'Part-Time') return false
  // Remote = job type "Remote" OR work mode "Work From Home"
  if (f.jobType === 'remote' && job.jobType !== 'Remote' && job.workMode !== 'Work From Home') return false
  return true
}

export async function fetchJobs(filters: JobFilters, page: number): Promise<JobsResult> {
  await wait(300)
  const all = jobs.filter((j) => matches(j, filters))
  const start = (page - 1) * PAGE_SIZE
  return { jobs: all.slice(start, start + PAGE_SIZE), found: all.length, pages: Math.ceil(all.length / PAGE_SIZE) }
}

export async function fetchJobBySlug(slug: string): Promise<Job | undefined> {
  await wait(150)
  return jobs.find((j) => j.slug === slug)
}

export const getCategories = () => categories

export function getLocations(): string[] {
  return [...new Set(jobs.map((j) => j.location))].sort()
}

// Skills suggestions follow the selected industry (hrbridge_jobs_skills_for_category)
export function getSkills(categorySlug: string): string[] {
  const pool = categorySlug ? jobs.filter((j) => j.category === categorySlug) : jobs
  return [...new Set(pool.flatMap((j) => j.skills))].sort()
}
