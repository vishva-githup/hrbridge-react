// SECTION 4: "How We Read a Mandate"  (blue block, 4 numbered questions, photo on the right)
// EDIT HERE: heading, intro line, the 4 questions, closing line, the photo.
import photo from '../../assets/images/how-we-read-a-mandate.png'
import pinkBarTall from '../../assets/shapes/pink-bar-tall.png'
import yellowDiagonal from '../../assets/shapes/yellow-diagonal.svg'
import Decor from '../common/Decor'
import Reveal from '../common/Reveal'

const questions = [
  'What does success in this role actually look like?',
  'Where is this talent most likely to sit?',
  'Why would the right candidate consider the move?',
  'What could prevent closure?',
]

export default function HowWeReadMandate() {
  return (
    <section className="mandate">
      <div className="container mandate-grid">
        <Reveal direction="left">
          <h2 className="heading light">How We Read a Mandate</h2>
          <p className="small-light">We do not begin with CVs. We begin with the hiring problem.</p>
          <ol className="num-list">{questions.map((q) => <li key={q}>{q}</li>)}</ol>
          <p className="small-light">HR Bridge builds the search strategy around these answers, not around a standard sourcing template.</p>
        </Reveal>
        <Reveal direction="right" className="mandate-photo-wrap">
          <img className="mandate-photo" src={photo} alt="Recruiter reviewing resumes" />
        </Reveal>
      </div>
      <span className="mandate-dot" />
      <Decor src={yellowDiagonal} className="decor-mandate-a" />
      <Decor src={pinkBarTall} className="decor-mandate-b" />
    </section>
  )
}
