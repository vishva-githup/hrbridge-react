// The pink side buttons (enquiry + resume) and the blue "scroll to top" circle.
// The top button only appears after you scroll down (like the live site).
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useResume } from '../../context/ResumeModalContext'

export default function FloatingButtons() {
  const [showTop, setShowTop] = useState(false)
  const { openResume } = useResume()
  const navigate = useNavigate()

  useEffect(() => {
    const onScroll = () => setShowTop(window.scrollY > 400)
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  return (
    <>
      <div className="float-side">
        <button type="button" aria-label="Send an enquiry" 
        onClick={() => { document.getElementById('enquiry-form')?.scrollIntoView({ behavior: 'smooth' }); }}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z" /></svg> <span className="float-tooltip">Enquiry</span>
        </button>
        <button type="button" aria-label="Submit your resume" onClick={() => openResume()}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="4" y="3" width="16" height="18" rx="2" /><path d="M8 8h8M8 12h8M8 16h5" /></svg><span className="float-tooltip">Submit Resume</span>
        </button>
      </div>
      <button type="button" aria-label="Scroll to top" className={`to-top ${showTop ? 'show' : ''}`}
        onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M6 15l6-6 6 6" /></svg>
      </button>
    </>
  )
}
