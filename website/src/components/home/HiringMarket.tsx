// SECTION 11: "The Market HR Teams Are Hiring Into"  (4 white cards with round blue icons)
// EDIT HERE: heading, and each card's title + text.
import blueBar from '../../assets/shapes/blue-bar.png'
import pinkBar from '../../assets/shapes/pink-bar.png'
import Decor from '../common/Decor'
import Reveal from '../common/Reveal'

const cards = [
  { title: 'Skills', text: 'Demand continues to rise for AI, data, cybersecurity and specialist capabilities.' },
  { title: 'Sectors', text: 'GCCs, manufacturing and digital-first businesses are creating new talent demand.' },
  { title: 'Candidates', text: 'Role scope, career growth and flexibility increasingly influence decisions alongside compensation.' },
  { title: 'Competition', text: 'High-demand candidates often move through multiple hiring processes simultaneously.' },
]

// white line icon inside each blue circle (simple SVG shapes)
const icons = [
  <><circle key="a" cx="12" cy="12" r="6" /><path key="b" d="M12 6v12M6 12h12" /></>,
  <><rect key="c" x="6" y="6" width="12" height="12" rx="1" /><path key="d" d="M9 10h6M9 13h4" /></>,
  <><circle key="e" cx="12" cy="9" r="3" /><path key="f" d="M6 18c0-3 2.5-5 6-5s6 2 6 5" /></>,
  <><rect key="g" x="7" y="5" width="10" height="14" rx="1" /><circle key="h" cx="12" cy="11" r="2" /></>,
]

export default function HiringMarket() {
  return (
    <section className="section market">
      <Decor src={blueBar} className="decor-market-a" />
      <Decor src={pinkBar} className="decor-market-b" />
      <div className="container">
        <Reveal><h2 className="heading center">The Market HR Teams are Hiring Into</h2></Reveal>
        <div className="market-grid">
          {cards.map((c, i) => (
            <Reveal key={c.title} className="market-card" delay={i * 100}>
              <span className="market-ico">
                <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="#fff" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">{icons[i]}</svg>
              </span>
              <h3>{c.title}</h3>
              <p>{c.text}</p>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  )
}
