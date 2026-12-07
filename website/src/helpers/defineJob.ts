// defineJob(): turns the SHORT info you write in a job file into a full Job.
// You only write the important fields. Everything optional gets a sensible default here.
import { categories } from '../data/categories'
import type { CategorySlug } from '../data/categories'
import { jobIcon } from './jobIcon'
import type { Job, JobType } from '../types/job'

// Defaults used when a job file does not set the field.
// Only the description text has defaults. The "More Details" fields (level, shift, notice period...)
// are NOT filled automatically: they show on the job page only when you write them in the job file.
const defaults = {
  postedDate: new Date().toISOString().slice(0, 10),
  about: 'We are hiring on behalf of a growing client. You will own the role end to end, work closely with the hiring manager and deliver measurable results in your first 90 days.',
  responsibilities: [
    'Own day-to-day delivery for the role',
    'Coordinate with internal teams and stakeholders',
    'Report progress weekly to the reporting manager',
    'Follow company policies and quality standards',
  ],
  qualifications: [
    'Relevant experience for the role',
    'Good communication and coordination skills',
    'Ability to work in a fast-paced environment',
  ],
}

// What a job file may contain. The first group is REQUIRED, the second group is OPTIONAL.
export interface JobInput {
  // ---- required ----
  code: string // unique, e.g. 'HRB1051'
  title: string
  category: CategorySlug
  location: string
  experience: string // e.g. '2-4 years' or 'Freshers Can Apply'
  jobType: JobType
  salary: number // per month
  skills: string[]
  // ---- optional ----
  slug?: string // page URL: /current-openings/<slug>. Default: made from the title (business-development)
  department?: string
  applyEmail?: string // e.g. 'nivetha@hrbridge.in' -> shows "How to Apply" text under the description
  icon?: string // file name from src/assets/job-icons WITHOUT the trailing "1.svg", e.g. 'Python-Developer'
  level?: string
  workMode?: string // 'Work From Office' | 'Work From Home' | 'Hybrid'
  shift?: string
  openings?: number
  priority?: string
  hiringType?: string
  shiftTiming?: string
  ageRange?: string
  minQualification?: string
  gender?: string
  preferredCourses?: string
  noticePeriod?: string
  languages?: string
  pincode?: string
  additionalPayout?: string
  benefits?: string
  postedDate?: string // 'YYYY-MM-DD'. Newest date is shown first on the site.
  about?: string // job description paragraph
  responsibilities?: string[] // bullet list shown under "Key Responsibilities"
  qualifications?: string[] // bullet list shown under "Required Qualifications & Skills"
  active?: boolean // set to false to HIDE the job without deleting the file
}

export function defineJob(input: JobInput): Job {
  const { icon, ...rest } = input
  const slug = input.slug ?? input.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
  return {
    ...defaults,
    ...rest,
    id: Number(input.code.replace(/\D/g, '')) || 0,
    slug,
    icon: icon ? jobIcon(icon) : undefined,
    categoryName: categories.find((c) => c.slug === input.category)?.name ?? input.category,
  }
}
