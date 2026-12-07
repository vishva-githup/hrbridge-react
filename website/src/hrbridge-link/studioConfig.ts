// =====================================================================
// HR BRIDGE LINK  (merge glue)            Belongs to: PART 1 - Website
// ---------------------------------------------------------------------
// WHAT THIS FILE DOES
// Knows where the Resume Studio (PART 2) lives and builds the address
// that opens it for ONE job:
//
//   http://localhost:3001/apply?role=Business%20Development&code=STS_2&jd=...&back=...
//
// The Studio's  /apply  page reads those four values (see
// resume-studio/frontend/app/apply/page.tsx).
//
// CHANGE THE STUDIO ADDRESS: set  VITE_STUDIO_URL  in website/.env
// =====================================================================
import type { Job } from '../types/job'

export const STUDIO_URL = String(import.meta.env.VITE_STUDIO_URL ?? 'http://localhost:3001').replace(/\/+$/, '')

/** The few job details the Studio needs. */
export interface StudioJob {
  title: string
  code: string
  description: string // plain text. The Studio scores the resume against it.
}

/** Address that opens the Studio's apply page (for one job, or generally when no job is given). */
export function buildStudioApplyUrl(job?: Pick<StudioJob, 'title' | 'code'> & { description?: string }): string {
  const params = new URLSearchParams()
  if (job) {
    params.set('role', job.title)
    params.set('code', job.code)
    if (job.description) params.set('jd', job.description.slice(0, 3000)) // keep the address short
  }
  params.set('back', window.location.href) // the Studio's "Back to HR Bridge" button returns here
  return `${STUDIO_URL}/apply?${params.toString()}`
}

/** Turn a job from src/data/jobs into the plain-text job description the Studio uses for its ATS score. */
export function jobDescriptionForStudio(job: Job): string {
  const lines: string[] = []
  if (job.about) lines.push(job.about, '')
  if (job.responsibilities?.length) lines.push('Key Responsibilities:', ...job.responsibilities.map((r) => `- ${r}`), '')
  if (job.qualifications?.length) lines.push('Required Qualifications & Skills:', ...job.qualifications.map((q) => `- ${q}`), '')
  if (job.skills?.length) lines.push(`Skills: ${job.skills.join(', ')}`)
  if (job.experience) lines.push(`Experience: ${job.experience}`)
  return lines.join('\n').trim()
}
