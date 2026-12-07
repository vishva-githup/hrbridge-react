// SECTION 14: "Frequently Asked Questions"  (14 questions in 2 columns, click to open)
// EDIT HERE: heading, and each question + answer. Add a new FAQ = add one line.
import Accordion from '../common/Accordion'
import Reveal from '../common/Reveal'

const faqs = [
  { title: 'What does HR Bridge do?', text: 'HR Bridge is a recruitment and HR consulting firm that connects businesses with qualified professionals across industries and functions.' },
  { title: 'What recruitment services do you offer?', text: 'We specialize in permanent hiring, executive search, leadership hiring, IT & Non‑IT recruitment, bulk hiring, campus hiring, and startup hiring.' },
  { title: 'Which industries do you recruit for?', text: 'We recruit across IT, Manufacturing, Healthcare, BFSI, Retail, Engineering, Logistics, Construction, Hospitality and Education.' },
  { title: 'What positions do you hire for?', text: 'We hire across entry‑level, mid‑level, senior management, and leadership roles in various functions and industries.' },
  { title: 'How can my company partner with HR Bridge?', text: 'Simply contact us through our website, email, or phone. Our team will understand your hiring needs and recommend the best recruitment solution.' },
  { title: 'How long does the recruitment process take?', text: 'The timeline depends on the role and hiring requirements. However, we focus on delivering quality candidates within the shortest possible time.' },
  { title: 'Do you provide executive or leadership hiring?', text: 'Yes. We specialize in recruiting senior management and leadership professionals through a confidential and strategic search process.' },
  { title: 'Do you support bulk or volume hiring?', text: 'Yes. We manage bulk hiring projects for organizations across multiple industries with dedicated recruitment teams.' },
  { title: 'Is there any registration fee for job seekers?', text: 'No. Our recruitment services are completely free for candidates.' },
  { title: 'How can I apply for a job?', text: 'You can apply through our Careers section above or submit your resume directly through our website.' },
  { title: 'Will I be notified if my profile is shortlisted?', text: 'Yes. Our recruitment team will contact shortlisted candidates regarding suitable opportunities and interview schedules.' },
  { title: 'Can I submit my resume even if there isn’t a suitable opening?', text: 'Absolutely. We’ll keep your profile in our talent database and reach out when a relevant opportunity becomes available.' },
  { title: 'How does HR Bridge ensure quality recruitment?', text: 'We follow a structured recruitment process that includes sourcing, screening, assessment, interview coordination, and continuous candidate engagement.' },
  { title: 'Why should I choose HR Bridge?', text: 'We combine industry expertise, quality‑focused recruitment, transparent communication, and personalized service to deliver the right talent for every business.' },
]

export default function FAQ() {
  return (
    <section className="faq" id="faq">
      <div className="container">
        <Reveal><h2 className="heading">Frequently Asked Questions</h2></Reveal>
        <Reveal><Accordion items={faqs} variant="faq" columns={2} /></Reveal>
      </div>
    </section>
  )
}
