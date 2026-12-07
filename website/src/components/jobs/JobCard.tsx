// One job box on the listing page (templates/card.php in the plugin).
import { Link } from 'react-router-dom'
import type { Job } from '../../types/job'
import Icon from '../common/Icon'

export default function JobCard({ job }: { job: Job }) {
  return (
    <Link className="job-card" to={`/current-openings/${job.slug}`}>
      <div className="job-card-head">
        {job.icon && <img className="job-icon" src={job.icon} alt="" loading="lazy" />}
        <span className="job-code">Code: {job.code}</span>
      </div>
      <h3 className="job-card-title">{job.title}</h3>
      <div className="job-card-meta">
        <span><Icon name="timer" size={18} />{job.jobType}</span>
        <span><Icon name="briefcase" size={18} />{job.experience}</span>
        <span><Icon name="pin" size={18} />{job.location}</span>
      </div>
      <span className="job-arrow"><Icon name="arrow" size={50} /></span>
    </Link>
  )
}
