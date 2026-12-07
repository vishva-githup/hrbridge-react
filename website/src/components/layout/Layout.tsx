// LAYOUT: Header on top, page in the middle (<Outlet />), Footer at the bottom,
// plus the floating buttons and the resume popup that every page shares.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import { ResumeContext } from '../../context/ResumeModalContext'
import type { ResumeJob } from '../../context/ResumeModalContext'
import ErrorBoundary from '../common/ErrorBoundary'
import ApplyModal from '../jobs/ApplyModal'
import FloatingButtons from './FloatingButtons'
import Footer from './Footer'
import Header from './Header'

export default function Layout() {
  const { pathname, hash } = useLocation()
  const [resume, setResume] = useState<{ open: boolean; job?: ResumeJob }>({ open: false })

  const openResume = useCallback((job?: ResumeJob) => setResume({ open: true, job }), [])
  const value = useMemo(() => ({ openResume }), [openResume])

  // "#about" style links scroll smoothly; any other page change goes to the top
  useEffect(() => {
    if (hash) setTimeout(() => document.getElementById(hash.slice(1))?.scrollIntoView({ behavior: 'smooth' }), 50)
    else window.scrollTo(0, 0)
  }, [pathname, hash])

  return (
    <ResumeContext.Provider value={value}>
      <Header />
      <ErrorBoundary key={pathname}>
        <Outlet />
      </ErrorBoundary>
      <Footer />
      <FloatingButtons />
      {resume.open && <ApplyModal job={resume.job} onClose={() => setResume({ open: false })} />}
    </ResumeContext.Provider>
  )
}
