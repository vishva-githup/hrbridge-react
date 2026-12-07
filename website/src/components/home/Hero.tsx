// SECTION 1: Hero  (top of the home page: big headline + Recruiter/Candidate form + 4-item strip)
// EDIT HERE: the headline words, the line under it, the 4 strip items.
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { submitEnquiry } from '../../services/apiService'
import heroBlue from '../../assets/shapes/hero-blue.png'
import Decor from '../common/Decor'

// the 4 white items inside the blue strip
const stripItems = ['Pan-India Reach', 'Industry-Specialist Search', 'End-to-End Recruitment', 'Candidate-First Approach']

export default function Hero() {
  const [status, setStatus] = useState<'idle' | 'sending' | 'sent'>('idle')
  const [error, setError] = useState('')

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setError('')
    setStatus('sending')
    const data = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>
    const result = await submitEnquiry({ ...data, type: 'recruiter' })
    if (result.ok) setStatus('sent')
    else {
      setStatus('idle')
      setError(result.message)
    }
  }

  return (
    <section className="hero">
      <Decor src={heroBlue} className="decor-hero" />
      <div className="container hero-grid">
        <div className="hero-left">
          <h1 className="hero-title">
            {/* the two blue tilted labels are separate spans so they can be rotated */}
            <span className="hero-chip chip-a"><span>Building</span></span>
            <span className="hero-line">Exceptional teams.</span>
            <span className="hero-chip chip-b"><span>Empowering</span></span>
            <span className="hero-line">Business growth.</span>
          </h1>
          <p className="hero-by">HR Bridge is built and operated by <a href="https://careerbaskets.com/" target="_blank" rel="noreferrer">Careerbasket Services Pvt Ltd.</a></p>
        </div>

        <div className="hero-right" id="enquiry-form">
          <div className="hero-tabs">
            <a href="#recruiter-form" className="tab">RECRUITER</a>
            <Link to="/current-openings" className="tab">CANDIDATE</Link>
          </div>
          <div className="hero-form" id="recruiter-form">
            {status === 'sent' ? <p className="form-success">Thanks! We have received your message and sent a confirmation to your email.</p> : (
              <form onSubmit={submit}>
                <input className="hp" name="botcheck" tabIndex={-1} autoComplete="off" aria-hidden="true" />
                <input name="name" placeholder="Full Name *" required />
                <input name="email" type="email" placeholder="Email Address *" required />
                <input name="phone" type="tel" placeholder="Phone Number *" required />
                <input name="company" placeholder="Company Name" />
                <textarea name="message" placeholder="Message..." rows={4} />
                {error && <p className="form-error-light" role="alert">{error}</p>}
                <button type="submit" className="btn-pill" disabled={status === 'sending'}>{status === 'sending' ? 'SENDING…' : 'SEND MESSAGE'}</button>
              </form>
            )}
          </div>
        </div>
      </div>

      <div className="container">
        <ul className="strip">{stripItems.map((s) => <li key={s}>{s}</li>)}</ul>
      </div>
    </section>
  )
}
