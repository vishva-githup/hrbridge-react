// SECTION 7: "Every Search Has a Different Level of Complexity"  (3 blue cards)
// EDIT HERE: heading, bottom line, and each card's title + list.
import pinkCircle from '../../assets/shapes/pink-circle.png'
import blueBar from '../../assets/shapes/blue-bar.png'
import Decor from '../common/Decor'
import Reveal from '../common/Reveal'

const cards = [
  { title: 'By Seniority', items: ['Entry', 'Mid-management', 'Senior management', 'Leadership'] },
  { title: 'By Hiring Need', items: ['Individual specialist', 'Replacement', 'New function', 'Team expansion', 'High-volume project'] },
  { title: 'By Search Complexity', items: ['Available talent market', 'Scarce talent', 'Confidential search', 'Location-constrained', 'High candidate competition'] },
]

// small yellow line icon inside the ring of each card (simple SVG shapes)
const ringIcons = [
  <path key="a" d="M9 7h6l3 3v8H9zM15 7v3h3M12 13l2 2" />,
  <path key="b" d="M8 8h8v8H8zM10 11h4M10 13h3" />,
  <><circle key="c" cx="11" cy="11" r="3" /><path key="d" d="M16 16l3 3M8 17c0-2 1.5-3 3-3" /></>,
]

export default function SearchComplexity() {
  return (
    <section className="section complexity">
      <Decor src={pinkCircle} className="decor-complexity-a" />
      <Decor src={blueBar} className="decor-complexity-b" />
      <div className="container">
        <Reveal><h2 className="heading">Every Search Has a Different Level of Complexity</h2></Reveal>
        <div className="blue-cards">
          {cards.map((c, i) => (
            <Reveal key={c.title} className="blue-card" delay={i * 120}>
              <h3>{c.title}</h3>
              <ul>{c.items.map((it) => <li key={it}>{it}</li>)}</ul>
              <span className="ring">
                <svg viewBox="0 0 28 28" width="36" height="36" fill="none" stroke="#FFD929" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">{ringIcons[i]}</svg>
              </span>
            </Reveal>
          ))}
        </div>
        <p className="center strong">The search strategy changes with the mandate, the process should too.</p>
      </div>
    </section>
  )
}
