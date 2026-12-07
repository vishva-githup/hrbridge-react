// SECTION 12: "What Working with HR Bridge Looks Like"  (photo + blue numbered accordion)
// EDIT HERE: heading, the photo, and each item's title + text (opens when clicked).
import photo from '../../assets/images/why-work-with-us.png'
import pinkCluster from '../../assets/shapes/pink-cluster.png'
import Accordion from '../common/Accordion'
import Decor from '../common/Decor'
import Reveal from '../common/Reveal'

const items = [
  { title: 'One Point of Contact', text: 'Accountability across the mandate.' },
  { title: 'Candidate Context', text: 'Intent, compensation, availability and recruiter observations.' },
  { title: 'Search Strategy', text: 'A mandate-specific search approach, not simply database access.' },
  { title: 'Pipeline Visibility', text: 'Clear status across the hiring funnel.' },
  { title: 'Qualified Shortlists', text: 'Relevant profiles rather than resume volume.' },
  { title: 'Closure Support', text: 'Support through interview, offer and joining.' },
]

export default function WorkingWithHRBridge() {
  return (
    <section className="section working">
      <Decor src={pinkCluster} className="decor-working" />
      <div className="container">
        <Reveal><h2 className="heading center">What Working with HR Bridge Looks Like</h2></Reveal>
        <div className="working-grid">
          <Reveal direction="left"><img className="working-photo" src={photo} alt="Team at work" /></Reveal>
          <Reveal direction="right"><Accordion items={items} variant="blue" /></Reveal>
        </div>
      </div>
    </section>
  )
}
