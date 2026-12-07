// SECTION 8: "Our Search Architecture"  (6 bordered boxes, each with a photo)
// EDIT HERE: heading, and each step's number, title, text and photo.
// Photos live in src/assets/images (step-1.png ... step-6.png). Replace the file or change the import.
import step1 from '../../assets/images/step-1.png'
import step2 from '../../assets/images/step-2.png'
import step3 from '../../assets/images/step-3.png'
import step4 from '../../assets/images/step-4.png'
import step5 from '../../assets/images/step-5.png'
import step6 from '../../assets/images/step-6.png'
import yellowCurve from '../../assets/shapes/yellow-curve.svg'
import Decor from '../common/Decor'
import Reveal from '../common/Reveal'

const steps = [
  { n: '01', title: 'Mandate Calibration', text: 'Role outcome, must-haves, compensation, reporting structure and candidate proposition.', photo: step1 },
  { n: '02', title: 'Talent Mapping', text: 'Target companies, adjacent sectors, talent pools and relevant sourcing channels.', photo: step2 },
  { n: '03', title: 'Search & Outreach', text: 'Databases, referrals, professional networks and targeted outreach.', photo: step3 },
  { n: '04', title: 'Screening & Qualification', text: 'Capability, career intent, compensation, availability and fit.', photo: step4 },
  { n: '05', title: 'Shortlist & Interview', text: 'Relevant profiles supported by recruiter context, not just CV forwarding.', photo: step5 },
  { n: '06', title: 'Offer to Onboarding', text: 'Interview coordination, negotiation, offer management and joining follow-up.', photo: step6 },
]

export default function SearchArchitecture() {
  return (
    <section className="section arch">
      <Decor src={yellowCurve} className="decor-arch" />
      <div className="container">
        <Reveal><h2 className="heading">Our Search Architecture</h2></Reveal>
        <div className="arch-grid">
          {steps.map((s, i) => {
            // rows alternate: row 1 = text|photo + photo|text, row 2 is mirrored, row 3 like row 1
            const row = Math.floor(i / 2)
            const isLeftColumn = i % 2 === 0
            const textFirst = row % 2 === 0 ? isLeftColumn : !isLeftColumn
            return (
              <Reveal key={s.n} className={`arch-box ${textFirst ? 'text-first' : 'photo-first'}`} delay={(i % 2) * 120}>
                <div className="arch-text">
                  <span className="arch-n">{s.n}</span>
                  <h3>{s.title}</h3>
                  <p>{s.text}</p>
                </div>
                <img src={s.photo} alt={s.title} loading="lazy" />
              </Reveal>
            )
          })}
        </div>
      </div>
    </section>
  )
}
