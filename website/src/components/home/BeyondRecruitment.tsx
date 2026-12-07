// SECTION 13: "Beyond Recruitment"  (blue list on the left, photo on the right)
// EDIT HERE: heading, sub line, the 6 list items, the photo.
import photo from '../../assets/images/hr-consulting.png'
import pinkCircle from '../../assets/shapes/pink-circle.png'
import yellowDiagonal from '../../assets/shapes/yellow-diagonal.svg'
import Decor from '../common/Decor'
import Reveal from '../common/Reveal'

const services = [
  'Employee onboarding and offboarding', 'HR processes and SOP', 'Policies and documentation',
  'Payroll management', 'Attendance and leave management', 'Employee lifecycle support',
]

export default function BeyondRecruitment() {
  return (
    <section className="section beyond">
      <Decor src={yellowDiagonal} className="decor-beyond-a" />
      <Decor src={pinkCircle} className="decor-beyond-b" />
      <div className="container">
        <Reveal>
          <h2 className="heading center">Beyond Recruitment</h2>
          <p className="center sub">HR Support for businesses that need structure beyond talent acquisition.</p>
        </Reveal>
        <div className="beyond-grid">
          <Reveal direction="left" className="beyond-list">
            <ol className="num-list">{services.map((s) => <li key={s}>{s}</li>)}</ol>
          </Reveal>
          <Reveal direction="right"><img className="beyond-photo" src={photo} alt="HR consulting meeting" /></Reveal>
        </div>
      </div>
    </section>
  )
}
