// SECTION 2: "About HR Bridge"  (blue block with Vision + Mission and the Register Now badge)
// EDIT HERE: heading, paragraph, Vision text, Mission text.
import { useResume } from '../../context/ResumeModalContext'
import clusterRight from '../../assets/shapes/cluster-right.png'
import Decor from '../common/Decor'
import Reveal from '../common/Reveal'
import RegisterBadge from './RegisterBadge'

export default function AboutHRBridge() {
  const { openResume } = useResume() // clicking the badge opens the resume popup

  return (
    <section className="about" id="about">
      <Decor src={clusterRight} className="decor-about" />
      <div className="container">
        <div className="about-top">
          <Reveal className="about-text">
            <h2 className="heading light">About HR Bridge</h2>
            <p>
              HR Bridge is a pan-India recruitment and HR consulting partner helping organisations hire the right talent with
              clarity, relevance and accountability. We deliver tailored hiring solutions across permanent, executive,
              leadership, specialist, volume and project-based roles, with a people-first approach grounded in business
              context, role outcomes and talent-market understanding.
            </p>
          </Reveal>
          <RegisterBadge onClick={() => openResume()} />
        </div>

        <div className="vm-grid">
          <Reveal className="vm-card">
            <h3>Our Vision</h3>
            <p>To become one of India’s most trusted recruitment partners recognised for connecting exceptional talent with organisations where they can create meaningful impact</p>
          </Reveal>
          <Reveal className="vm-card" delay={120}>
            <h3>Our Mission</h3>
            <p>To make recruitment more precise, transparent and human by understanding the business before beginning the search, delivering relevant talent with speed and precision, creating a respectful candidate experience and building long-term client partnerships.</p>
          </Reveal>
        </div>
      </div>
    </section>
  )
}
