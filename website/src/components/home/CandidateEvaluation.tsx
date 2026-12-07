// SECTION 10: "Candidate Evaluation Framework"  (heading on the left, 6 rows on the right)
// EDIT HERE: heading, the line under it, and each row's label + question.
import yellowDiagonal from '../../assets/shapes/yellow-diagonal.svg'
import Decor from '../common/Decor'
import Reveal from '../common/Reveal'

const rows = [
  ['Capability', 'Can the candidate perform the role?'],
  ['Context', 'Have they worked in a comparable business environment?'],
  ['Career intent', 'Why are they considering a move?'],
  ['Compensation fit', 'Are expectations aligned with the mandate?'],
  ['Availability', 'Notice period, location and joining feasibility.'],
  ['Role fit', 'Does the opportunity genuinely make sense for the candidate?'],
]

export default function CandidateEvaluation() {
  return (
    <section className="section evaluation">
      <Decor src={yellowDiagonal} className="decor-eval" />
      <div className="container eval-grid">
        <Reveal direction="left" className="eval-left">
          <h2 className="heading">Candidate Evaluation Framework</h2>
          <p>A profile is shortlisted only when the role and the candidate make sense for each other.</p>
        </Reveal>
        <Reveal direction="right" className="eval-list">
          {rows.map(([label, question]) => (
            <div key={label} className="eval-row"><span className="eval-k"><i>»</i>{label}</span><span className="eval-v">{question}</span></div>
          ))}
        </Reveal>
      </div>
    </section>
  )
}
