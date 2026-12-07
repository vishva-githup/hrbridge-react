// TYPES: describe the shape of our data. TypeScript warns us if we use it wrongly.
// This replaces the plugin's custom fields (hrbridge_jobs_fields() in PHP).

export type JobType = 'Full-Time' | 'Part-Time' | 'Remote' | 'Internship' | 'Contract' | 'Freelance'

export interface Job {
  id: number
  slug: string // used in the URL
  title: string
  code: string
  icon?: string // optional icon image path
  location: string
  experience: string
  salary: number // per month
  jobType: JobType
  level?: string
  workMode?: string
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
  department?: string
  additionalPayout?: string
  benefits?: string
  category: string // industry slug, e.g. "technology"
  categoryName: string // industry label, e.g. "Technology"
  skills: string[]
  postedDate: string // ISO date
  about: string // job description paragraph
  responsibilities: string[]
  qualifications: string[]
  applyEmail?: string // shows a "How to Apply" line with this email
  active?: boolean // false = hidden
}

// What the search bar can filter on (same 5 inputs as the plugin)
export interface JobFilters {
  keyword: string
  jobType: '' | 'full-time' | 'part-time' | 'remote'
  category: string
  location: string
  skill: string
}

export const EMPTY_FILTERS: JobFilters = { keyword: '', jobType: '', category: '', location: '', skill: '' }

// What the "server" sends back for one page of results
export interface JobsResult {
  jobs: Job[]
  found: number
  pages: number
}
