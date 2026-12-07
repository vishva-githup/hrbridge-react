// "Submit Your Resume" popup (blue box, same fields as hrbridge.in).
// Opened from: the job page "Apply for this job" button, the pink floating button, the "Register Now" badge.
// On submit the data + resume file go to the mail server, which emails:
//   1) a thank-you mail to the candidate   2) the application (with resume) to the organization
import { useEffect, useRef, useState } from 'react'
import type { ResumeJob } from '../../context/ResumeModalContext'
import { submitApplication } from '../../services/apiService'
import Icon from '../common/Icon'
// HR BRIDGE LINK (merge): first screen of the popup, lets the candidate open the Resume Studio
import StudioChoice from '../../hrbridge-link/StudioChoice'

const MAX_MB = 5

// ---- DROPDOWN OPTIONS (edit here) ----
const experienceOptions = ['Fresher', '1-2 Years', '2-3 Years', '3-6 Years', '6+ Years']
// "Select Job Role" list (only shown when the popup is opened WITHOUT a job, e.g. from the floating button)
const jobRoleOptions = [
  'Accountant', 'Business Development', 'Head - Productions', 'Head - Sponsorship', 'Head - Branding and Marketing', 'Lead - Digital',
  'Head - Event/Marketing', 'Finance & Investment Readiness Associate', 'Video Editor', 'Event Production Manager',
  'Senior Business Development Manager', 'Client Servicing Executive', 'Interns', 'Graphic Designer', 'Head - Admissions',
  'Director - Admissions', 'Head - Digital Marketing', 'Manager - Outreach', 'Head - Outreach', 'Registrar',
  'Manager - Institutional Partnerships', 'Director - Institutional Partnerships', 'Content Writer', 'Student Advisor',
  'Python Developer', 'Java Developer', 'DevOps Engineer', 'Full Stack Developer', 'UI/UX Designer', 'Frontend Developer',
  'Quality Analyst', 'Data Analyst', 'Business Analyst', 'IT Recruiter', 'Mechanical Engineer', 'Electrical Engineer',
  'Structural Engineer', 'CAD Designer', 'Social Media Manager', 'Digital Marketing Executive', 'Quality Engineer',
  'Quality Control Inspector', 'CNC Programmer', 'Supply Chain Executive', 'Plant HR Executive', 'Engineering Manager',
  'Civil Site Engineer', 'Embedded Systems Engineer', 'Admin Executive', 'HR Executive',
]

export default function ApplyModal({ job, onClose }: { job?: ResumeJob; onClose: () => void }) {
  // HR BRIDGE LINK (merge): 'choose' = Studio-or-upload screen, 'upload' = the normal upload form below
  const [step, setStep] = useState<'choose' | 'upload'>('choose')
  const [status, setStatus] = useState<'idle' | 'sending' | 'sent'>('idle')
  const [file, setFile] = useState<File | null>(null)
  const [error, setError] = useState('')
  const [dragging, setDragging] = useState(false)
  const [email, setEmail] = useState('')
  const fileInput = useRef<HTMLInputElement>(null)

  // Escape closes the popup; the page behind does not scroll while it is open
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = ''
    }
  }, [onClose])

  function chooseFile(f: File | undefined) {
    setError('')
    if (!f) return
    if (!/\.(pdf|docx?)$/i.test(f.name)) return setError('Please upload a PDF, DOC or DOCX file.')
    if (f.size > MAX_MB * 1024 * 1024) return setError(`File is larger than ${MAX_MB}MB.`)
    setFile(f)
  }

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!file) return setError('Please upload your resume.')
    setError('')
    setStatus('sending')
    const data = new FormData(e.currentTarget)
    data.set('resume', file)
    setEmail(String(data.get('email') ?? ''))
    const result = await submitApplication(data)
    if (result.ok) setStatus('sent')
    else {
      setStatus('idle')
      setError(result.message)
    }
  }

  // HR BRIDGE LINK (merge): step 1 = choose how to apply. Everything below this block is the original upload form.
  if (step === 'choose') {
    return (
      <div className="modal" onClick={(e) => e.target === e.currentTarget && onClose()}>
        <div className="modal-box" role="dialog" aria-modal="true" aria-label="Apply to this job">
          <button type="button" className="modal-close" aria-label="Close" onClick={onClose}><Icon name="close" size={14} /></button>
          <StudioChoice job={job} onUpload={() => setStep('upload')} />
        </div>
      </div>
    )
  }

  return (
    <div className="modal" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal-box" role="dialog" aria-modal="true" aria-label="Submit your resume">
        <button type="button" className="modal-close" aria-label="Close" onClick={onClose}><Icon name="close" size={14} /></button>

        <h3>Submit Your Resume</h3>
        <p className="modal-sub">Upload your resume and our team will contact you.</p>
        {status !== 'sent' && (
          <button type="button" className="modal-back" onClick={() => setStep('choose')}>← Other ways to apply</button>
        )}

        {status === 'sent' ? (
          <div className="apply-success">
            <span className="apply-tick">✓</span>
            <h4>Thank you! Your application is received.</h4>
            <p>We have sent a confirmation to <b>{email}</b>. Our team will contact you soon.</p>
            <button type="button" className="apply-submit" onClick={onClose}>Close</button>
          </div>
        ) : (
          <form className="apply-form" onSubmit={submit}>
            {/* hidden anti-spam field: real visitors never see or fill it */}
            <input className="hp" name="botcheck" tabIndex={-1} autoComplete="off" aria-hidden="true" />

            {job ? (
              <>
                {/* locked fields: job code + job role */}
                <input name="jobCode" value={job.code} readOnly className="locked" aria-label="Job code" />
                <input name="jobRole" value={job.title} readOnly className="locked" aria-label="Job role" />
              </>
            ) : (
              <select name="jobRole" defaultValue="" required className="full">
                <option value="" disabled>Select Job Role</option>
                {jobRoleOptions.map((o) => <option key={o}>{o}</option>)}
              </select>
            )}

            <input name="name" placeholder="Full name" required />
            <input name="email" type="email" placeholder="you@email.com" required />
            <input name="phone" type="tel" placeholder="Mobile Number" required />
            <select name="experience" defaultValue="" required>
              <option value="" disabled>Select Experience</option>
              {experienceOptions.map((o) => <option key={o}>{o}</option>)}
            </select>
            <input name="noticePeriod" placeholder="Notice Period (M)" inputMode="numeric" />
            <input name="currentCtc" placeholder="Current CTC" />
            <input name="expectedCtc" placeholder="Expected CTC" className="full" />

            {/* upload box: click or drag a file onto it */}
            <div className={`dropzone ${dragging ? 'is-drag' : ''} ${file ? 'has-file' : ''}`}
              role="button" tabIndex={0}
              onClick={() => fileInput.current?.click()}
              onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && fileInput.current?.click()}
              onDragOver={(e) => { e.preventDefault(); setDragging(true) }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => { e.preventDefault(); setDragging(false); chooseFile(e.dataTransfer.files[0]) }}>
              <span className="dz-icon">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 16V4M7 9l5-5 5 5M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" /></svg>
              </span>
              <b>{file ? file.name : 'Upload a file'}</b>
              <small>Drag and drop files here</small>
              <small className="dz-limit">PDF, DOC or DOCX · Maximum {MAX_MB}MB</small>
              <input ref={fileInput} type="file" accept=".pdf,.doc,.docx" hidden onChange={(e) => chooseFile(e.target.files?.[0])} />
            </div>

            {/* message area (errors show here) */}
            <p className={`apply-msg ${error ? 'is-error' : ''}`} role="alert">{error}</p>

            <button type="submit" className="apply-submit" disabled={status === 'sending'}>
              {status === 'sending' ? 'Sending…' : 'Submit Resume'}
            </button>
          </form>
        )}
      </div>
    </div>
  )
}
