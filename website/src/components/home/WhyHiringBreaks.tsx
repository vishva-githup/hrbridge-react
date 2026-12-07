// SECTION 3: "Why Hiring Breaks"  (photo on the left, 4 boxes on the right)
// EDIT HERE: heading, the two lines of text, the photo, the 4 box texts.
import photo from '../../assets/images/why-hiring-breaks.png'
import pinkBar from '../../assets/shapes/pink-bar.png'
import Decor from '../common/Decor'
import Reveal from '../common/Reveal'

// the 4 boxes (box 1 and 4 are white with black corners, box 2 and 3 are blue)
const boxes = [
  'The Job Description does not always capture the actual business need.',
  'The same profiles often circulate across multiple agencies.',
  'Candidate intent is checked too late in the process.',
  'Hiring managers spend time filtering profiles instead of interviewing relevant candidates.',
]

export default function WhyHiringBreaks() {
  return (
    <section className="section why">
      <Decor src={pinkBar} className="decor-why" />
      <div className="container">
        <Reveal>
          <h2 className="heading">Why Hiring Breaks</h2>
          <p className="lead"><b>Hiring usually breaks before the interview begins</b>.<br />The real challenge is rarely finding resumes. It is finding the right person with the right reason to move.</p>
        </Reveal>
        <div className="why-grid">
          <Reveal direction="left"><img className="why-photo" src={photo} alt="Hiring discussion" /></Reveal>
          <Reveal direction="right" className="why-boxes">
            {boxes.map((text, i) => (
              <div key={text} className={`why-box ${i === 0 || i === 3 ? 'white' : 'blue'}`}><p>{text}</p></div>
            ))}
          </Reveal>
        </div>
      </div>
    </section>
  )
}
