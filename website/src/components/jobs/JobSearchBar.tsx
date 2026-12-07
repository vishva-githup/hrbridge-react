// The blue search box (5 filters + popular searches + clear button).
import { getCategories, getLocations, getSkills } from '../../services/jobService'
import type { JobFilters } from '../../types/job'
import Icon from '../common/Icon'
import SuggestInput from './SuggestInput'

const POPULAR = ['Analyst', 'Intern', 'Developer', 'Manager', 'Executive', 'Engineer', 'Head']

interface Props {
  filters: JobFilters
  setFilter: <K extends keyof JobFilters>(key: K, value: JobFilters[K]) => void
  clearFilters: () => void
  hasFilters: boolean
}

export default function JobSearchBar({ filters, setFilter, clearFilters, hasFilters }: Props) {
  // Skills suggestions follow the selected industry (like the plugin)
  const skills = getSkills(filters.category)

  function changeIndustry(category: string) {
    setFilter('category', category)
    // drop a typed skill that does not belong to the new industry
    if (filters.skill && !getSkills(category).some((s) => s.toLowerCase().includes(filters.skill.toLowerCase()))) {
      setFilter('skill', '')
    }
  }

  return (
    <div className="search">
      <div className="search-fields">
        <div>
          <label>JOB TITLE</label>
          <input type="text" placeholder="Job Title or Code" autoComplete="off"
            value={filters.keyword} onChange={(e) => setFilter('keyword', e.target.value)} />
        </div>
        <div>
          <label>JOB TYPE</label>
          <select value={filters.jobType} onChange={(e) => setFilter('jobType', e.target.value as JobFilters['jobType'])}>
            <option value="">All Job Types</option>
            <option value="full-time">Full Time</option>
            <option value="part-time">Part Time</option>
            <option value="remote">Remote</option>
          </select>
        </div>
        <div>
          <label>INDUSTRY</label>
          <select value={filters.category} onChange={(e) => changeIndustry(e.target.value)}>
            <option value="">All Industries</option>
            {getCategories().map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}
          </select>
        </div>
        <div>
          <label>SKILLS</label>
          <SuggestInput name="skill" placeholder="Search Skills" value={filters.skill} options={skills} onChange={(v) => setFilter('skill', v)} />
        </div>
        <div>
          <label>LOCATION</label>
          <SuggestInput name="location" placeholder="Location" value={filters.location} options={getLocations()} onChange={(v) => setFilter('location', v)} />
        </div>
      </div>

      <div className="popular">
        <b>Popular Searches:</b>
        {POPULAR.map((w) => (
          <button key={w} type="button" className="popular-link" onClick={() => setFilter('keyword', w)}>{w}</button>
        ))}
        {hasFilters && (
          <button type="button" className="clear-btn" onClick={clearFilters}>
            <Icon name="close" size={14} /> Clear Filters
          </button>
        )}
      </div>
    </div>
  )
}
