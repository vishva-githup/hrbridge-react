// Single job page  ->  /current-openings/business-development  (same as hrbridge.in)
// LEFT: icon + title, "Job Description" (+ Key Responsibilities, Qualifications, How to Apply), Skills.
// RIGHT: salary card + "Apply for this job", then a "More Details" card (only if you filled those fields).
// Every row/section is hidden automatically when its value is empty.
import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import Icon from '../components/common/Icon'
import type { IconName } from '../components/common/Icon'
import { useResume } from '../context/ResumeModalContext'
import { usePageMeta } from '../hooks/usePageMeta'
// HR BRIDGE LINK (merge): turns this job into the plain-text description the Resume Studio scores against
import { jobDescriptionForStudio } from '../hrbridge-link/studioConfig'
import { fetchJobBySlug } from '../services/jobService'
import type { Job } from '../types/job'

// One icon-circle row in the sidebar. Hidden when value is empty.
function Row({ icon, value, label }: { icon: IconName; value?: string; label: string }) {
  if (!value || !value.trim()) return null
  return (
    <div className="row">
      <span className="row-ico"><Icon name={icon} size={25} /></span>
      <div><b>{value}</b><small>{label}</small></div>
    </div>
  )
}

export default function JobDetailPage() {
  const { slug = '' } = useParams() // reads ":slug" from the URL (trailing "/" is fine)
  const [job, setJob] = useState<Job | null | undefined>(undefined) // undefined = loading, null = not found
  const { openResume } = useResume() // opens the shared resume popup
  const [shareText, setShareText] = useState('Share this job')

  usePageMeta(job ? `${job.title} - HR Bridge` : 'Current Openings - HR Bridge', job?.about)

  useEffect(() => {
    fetchJobBySlug(slug.replace(/\/$/, '')).then((j) => setJob(j ?? null))
    window.scrollTo(0, 0)
  }, [slug])

  if (job === undefined) return <main className="container"><p className="empty">Loading…</p></main>
  if (job === null) return (
    <main className="container"><p className="empty">Job not found. <Link to="/current-openings">Back to openings</Link></p></main>
  )

  async function share() {
    const data = { title: document.title, url: location.href }
    if (navigator.share) await navigator.share(data).catch(() => {})
    else if (navigator.clipboard) {
      await navigator.clipboard.writeText(location.href)
      setShareText('Link copied!')
    }
  }

  const metaLine = [job.location, job.jobType, job.workMode, job.level].filter(Boolean) as string[]
  const posted = new Date(job.postedDate).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
  const responsibilities = job.responsibilities ?? []
  const qualifications = job.qualifications ?? []
  const skills = job.skills ?? []

  // "More Details" box: [icon, value, label]. Only rows that have a value are shown.
  const more: [IconName, string | undefined, string][] = [
    ['users', job.openings ? String(job.openings) : undefined, 'Openings'], ['briefcase', job.workMode, 'Work Mode'], ['award', job.level, 'Level'],
    ['clock', job.shift, 'Shift'], ['flag', job.priority, 'Priority'], ['briefcase', job.hiringType, 'Hiring Type'],
    ['clock', job.shiftTiming, 'Shift Timing'], ['user', job.ageRange, 'Age Range'], ['grad', job.minQualification, 'Minimum Qualification'],
    ['user', job.gender, 'Preferred Gender'], ['award', job.preferredCourses, 'Preferred Courses'], ['clock', job.noticePeriod, 'Notice Period'],
    ['globe', job.languages, 'Languages'], ['pin', job.pincode, 'Pincode'], ['briefcase', job.department, 'Department'],
    ['wallet', job.additionalPayout, 'Additional Payout'], ['gift', job.benefits, 'Benefits'],
  ]
  const hasMore = more.some(([, value]) => value && value.trim())

  return (
    <main className="job-single">
      <div className="job-wrap">
        {/* LEFT: title, description, skills */}
        <article className="job-main">
          <div className="titlebar">
            {job.icon && <img className="job-icon job-icon-lg" src={job.icon} alt="" />}
            <div>
              <h1>{job.title}</h1>
              <div className="metaline">{metaLine.map((m) => <span key={m}>{m}</span>)}</div>
            </div>
          </div>

          <h2>Job Description</h2>
          <div className="jd">
            {job.about && <p>{job.about}</p>}
            {responsibilities.length > 0 && (
              <>
                <h3>Key Responsibilities</h3>
                <ul>{responsibilities.map((r) => <li key={r}>{r}</li>)}</ul>
              </>
            )}
            {qualifications.length > 0 && (
              <>
                <h3>Required Qualifications &amp; Skills</h3>
                <ul>{qualifications.map((q) => <li key={q}>{q}</li>)}</ul>
              </>
            )}
            {job.applyEmail && (
              <>
                <h3>How to Apply</h3>
                <p>
                  Interested candidates can share their updated CV with{' '}
                  <a href={`mailto:${job.applyEmail}`}><b>{job.applyEmail}</b></a>, mentioning {job.title} in the subject line.
                </p>
              </>
            )}
          </div>

          {skills.length > 0 && (
            <>
              <h2>Skills Required</h2>
              <div className="skill-tags">{skills.map((s) => <span key={s}>{s}</span>)}</div>
            </>
          )}
        </article>

        {/* RIGHT: sidebar */}
        <aside className="job-side">
          <div className="sbox">
            <div className="loc"><Icon name="pin" size={18} /><b>{job.location}</b></div>
            <p className="note">Interested in this role? Apply now with your updated resume.</p>
            {job.salary > 0 && (
              <>
                <div className="salary">₹{job.salary.toLocaleString('en-IN')}</div>
                <div className="salary-l">Salary per month</div>
              </>
            )}
            <Row icon="timer" value={job.jobType} label="Job Type" />
            <Row icon="tag" value={job.categoryName} label="Industry" />
            <Row icon="briefcase" value={job.experience} label="Experience" />
            <Row icon="calendar" value={posted} label="Posted" />
            <Row icon="tag" value={job.code} label="Code" />
            <button type="button" className="btn btn-blue" onClick={() => openResume({ title: job.title, code: job.code, description: jobDescriptionForStudio(job) })}>Apply for this job</button>
            <button type="button" className="share" onClick={share}><Icon name="share" />{shareText}</button>
          </div>

          {hasMore && (
            <div className="sbox">
              <h3>More Details</h3>
              {more.map(([icon, value, label]) => <Row key={label} icon={icon} value={value} label={label} />)}
            </div>
          )}
        </aside>
      </div>
    </main>
  )
}
