// SECTION 5: "The Hiring Problems We Solve"  (5 cards with icons)
// EDIT HERE: heading, and each card's icon + title + text.
import campus from '../../assets/icons/Campus-Early-Career-Hiring.svg'
import growth from '../../assets/icons/Growth-Mandates.svg'
import leadership from '../../assets/icons/Leadership-Critical-Roles.svg'
import specialist from '../../assets/icons/Specialist-Mandates.svg'
import volume from '../../assets/icons/Volume-Hiring.svg'
import clusterLeft from '../../assets/shapes/cluster-left.svg'
import Decor from '../common/Decor'
import Reveal from '../common/Reveal'

const cards = [
  { icon: specialist, title: 'Specialist Mandates', text: 'Roles requiring specific domain, technical or functional experience.' },
  { icon: leadership, title: 'Leadership & Critical Roles', text: 'Roles where judgement, stakeholder fit and business context matter as much as sourcing.' },
  { icon: growth, title: 'Growth Mandates', text: 'Multiple roles across sales, operations, technology and support functions during expansion.' },
  { icon: volume, title: 'Volume Hiring', text: 'Structured hiring where scale, screening consistency and turnaround become critical.' },
  { icon: campus, title: 'Campus & Early-Career Hiring', text: 'Entry-level recruitment requiring reach, assessment and coordinated engagement.' },
]

export default function HiringProblems() {
  return (
    <section className="section problems" id="services">
      <Decor src={clusterLeft} className="decor-problems" />
      <div className="container">
        <Reveal><h2 className="heading center">The Hiring Problems We Solve</h2></Reveal>
        <div className="problem-grid">
          {cards.map((c, i) => (
            <Reveal key={c.title} className="problem-card" delay={(i % 3) * 100}>
              <img src={c.icon} alt="" />
              <h3>{c.title}</h3>
              <p>{c.text}</p>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  )
}
