// SECTION 6: "Industry Hiring Is Not One Market"  (5 clickable tabs, text changes per tab)
// EDIT HERE: heading, and for each industry: name + mandates + challenge.
import { useState } from 'react'
import Reveal from '../common/Reveal'

const industries = [
  { name: 'Technology', mandates: 'Developers, product, data, cybersecurity', challenge: 'Skill scarcity, fast-moving markets and competing offers' },
  { name: 'BFSI', mandates: 'Sales, operations, risk, finance', challenge: 'Domain knowledge, compliance exposure and compensation alignment' },
  { name: 'Real Estate & Construction', mandates: 'Projects, sales, finance, procurement', challenge: 'Sector experience, location mobility and execution exposure' },
  { name: 'Healthcare & Pharma', mandates: 'Commercial, operations and technical functions', challenge: 'Specialised domain knowledge and regulatory context' },
  { name: 'Consumer / Retail', mandates: 'Sales, category, operations and digital', challenge: 'Scale, speed and consistency of hiring' },
]

export default function IndustryHiring() {
  const [active, setActive] = useState(0)
  const current = industries[active]

  return (
    <section className="industries" id="industries">
      <Reveal className="industries-box">
        <h2 className="heading center">Industry Hiring is Not One Market</h2>
        <div className="pills">
          {industries.map((ind, i) => (
            <button key={ind.name} type="button" className={i === active ? 'pill on' : 'pill'} onClick={() => setActive(i)}>{ind.name}</button>
          ))}
        </div>
        {/* key={active} restarts the fade animation every time the tab changes */}
        <div className="industry-info" key={active}>
          <div><h3>Typical Hiring Mandates</h3><p>{current.mandates}</p></div>
          <div><h3>Typical Talent Challenge</h3><p>{current.challenge}</p></div>
        </div>
      </Reveal>
    </section>
  )
}
