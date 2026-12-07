// CUSTOM HOOK: the brain of the listing page.
// It is the React version of hrbridge-jobs.js (filters, debounce, load more, clear).
import { useEffect, useState } from 'react'
import { fetchJobs } from '../services/jobService'
import { EMPTY_FILTERS } from '../types/job'
import type { Job, JobFilters } from '../types/job'

export function useJobs() {
  const [filters, setFilters] = useState<JobFilters>(EMPTY_FILTERS)
  const [page, setPage] = useState(1)
  const [jobs, setJobs] = useState<Job[]>([])
  const [found, setFound] = useState(0)
  const [pages, setPages] = useState(0)
  const [loading, setLoading] = useState(true)

  // Update ONE filter and go back to page 1
  function setFilter<K extends keyof JobFilters>(key: K, value: JobFilters[K]) {
    setFilters((prev) => ({ ...prev, [key]: value }))
    setPage(1)
  }

  const clearFilters = () => {
    setFilters(EMPTY_FILTERS)
    setPage(1)
  }

  const hasFilters = Object.values(filters).some((v) => v.trim() !== '')

  // Runs whenever filters or page change.
  useEffect(() => {
    let cancelled = false // ignore old responses (plugin used a "req" counter for this)
    setLoading(true)
    // wait 350ms after typing stops (debounce), like the plugin
    const timer = setTimeout(async () => {
      const res = await fetchJobs(filters, page)
      if (cancelled) return
      // page 1 replaces the list, page 2+ appends ("Load More")
      setJobs((prev) => (page === 1 ? res.jobs : [...prev, ...res.jobs]))
      setFound(res.found)
      setPages(res.pages)
      setLoading(false)
    }, 350)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [filters, page])

  return { filters, setFilter, clearFilters, hasFilters, jobs, found, loading, canLoadMore: page < pages, loadMore: () => setPage((p) => p + 1) }
}
