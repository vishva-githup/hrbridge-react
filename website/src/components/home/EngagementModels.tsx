// SECTION 9: "Engagement Models"  (3 items with round blue icons)
// EDIT HERE: heading, sub line, and each item's icon + title + text.
import contingency from '../../assets/icons/Contingency.svg'
import project from '../../assets/icons/Project.svg'
import retained from '../../assets/icons/Retained.svg'
import clusterRight from '../../assets/shapes/cluster-right.png'
import Decor from '../common/Decor'
import Reveal from '../common/Reveal'

const models = [
  { icon: contingency, title: 'Contingency', text: 'Pay on successful closure ideal for standard, well-defined roles.' },
  { icon: retained, title: 'Retained', text: 'A committed, priority engagement for critical or leadership mandates.' },
  { icon: project, title: 'Project / RPO', text: 'Scaled support for bulk hiring or time-bound hiring drives.' },
]

export default function EngagementModels() {
  return (
    <section className="section engagement">
      <Decor src={clusterRight} className="decor-engagement" />
      <div className="container">
        <Reveal>
          <h2 className="heading center">Engagement Models</h2>
          <p className="center sub">Chosen with you, based on the role, urgency, and volume.</p>
        </Reveal>
        <div className="eng-grid">
          {models.map((m, i) => (
            <Reveal key={m.title} className="eng-item" delay={i * 120}>
              <span className="eng-ico"><img src={m.icon} alt="" /></span>
              <h3>{m.title}</h3>
              <p>{m.text}</p>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  )
}
