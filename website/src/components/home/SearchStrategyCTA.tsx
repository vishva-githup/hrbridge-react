// SECTION 15: "Have a Role that needs a better Search strategy?"  (last call-to-action with 2 buttons)
// EDIT HERE: heading, the line under it, the 2 button labels.
import { Link } from 'react-router-dom'
import Reveal from '../common/Reveal'

export default function SearchStrategyCTA() {
  return (
    <section className="cta">
      <Reveal className="container center">
        <h2 className="heading center">Have a Role that needs a better Search strategy?</h2>
        <p>Tell us what success looks like. We build the search around it.</p>
        <div className="cta-btns">
          <a href="#recruiter-form" className="btn-pill sm">HIRE TALENT</a>
          <Link to="/current-openings" className="btn-pill sm">BUILD YOUR CAREER</Link>
        </div>
      </Reveal>
    </section>
  )
}
