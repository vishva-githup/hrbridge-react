// "Current Openings" page = the [hrbridge_jobs] shortcode (templates/listing.php).
import JobCard from '../components/jobs/JobCard'
import JobSearchBar from '../components/jobs/JobSearchBar'
import { useJobs } from '../hooks/useJobs'

export default function JobsPage() {
  const { filters, setFilter, clearFilters, hasFilters, jobs, found, loading, canLoadMore, loadMore } = useJobs()

  return (
    <main className="container jobs-page">
      <h1 className="page-title">Current Openings</h1>
      <JobSearchBar filters={filters} setFilter={setFilter} clearFilters={clearFilters} hasFilters={hasFilters} />

      <h4 className="job-count">Showing {found} job{found === 1 ? '' : 's'}</h4>

      <div className={`job-grid ${loading ? 'loading' : ''}`}>
        {jobs.map((job) => <JobCard key={job.slug} job={job} />)}
        {!loading && jobs.length === 0 && (
          <div className="empty">No jobs found. Try changing or clearing your filters.</div>
        )}
      </div>

      {canLoadMore && (
        <div className="more-wrap"><button type="button" className="more-btn" onClick={loadMore}>Load More</button></div>
      )}
    </main>
  )
}
