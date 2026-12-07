// =====================================================================
// HR BRIDGE LINK  (merge glue)            Belongs to: PART 1 - Website
// ---------------------------------------------------------------------
// WHAT THIS FILE DOES
// The first screen of the "Apply" popup. The candidate chooses:
//   [ Build my resume with Resume Studio ]   -> opens PART 2 (the Studio)
//   [ I already have a resume ]              -> the website's normal upload form
// It is shown inside  components/jobs/ApplyModal.tsx.
// =====================================================================
import type { ResumeJob } from '../context/ResumeModalContext'
import { buildStudioApplyUrl } from './studioConfig'

export default function StudioChoice({ job, onUpload }: { job?: ResumeJob; onUpload: () => void }) {
  return (
    <>
      <h3>{job ? `Apply for ${job.title}` : 'Apply with HR Bridge'}</h3>
      <p className="modal-sub">Choose how you want to apply.</p>

      <div className="choice-grid">
        {/* option 1: go to the Resume Studio */}
        <section className="choice-card is-main">
          <span className="choice-tag">Recommended</span>
          <h4>Build my resume</h4>
          <ul>
            <li>Create a new resume or improve your old one</li>
            <li>See an ATS score for {job ? 'this exact job' : 'your target job'}</li>
            <li>Send it to HR Bridge in one click. No file to attach</li>
          </ul>
          <p className="choice-note">Uses HR Bridge Resume Studio. A free account takes about a minute.</p>
          <a className="choice-btn" href={buildStudioApplyUrl(job)}>Open Resume Studio →</a>
        </section>

        {/* option 2: the website's own upload form */}
        <section className="choice-card">
          <h4>I already have a resume</h4>
          <ul>
            <li>Upload your PDF or Word file</li>
            <li>Fill a short form</li>
            <li>Apply right here on this page</li>
          </ul>
          <button type="button" className="choice-btn alt" onClick={onUpload}>Upload my resume</button>
        </section>
      </div>
    </>
  )
}
