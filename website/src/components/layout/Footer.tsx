// FOOTER (same layout as hrbridge.in): logo on top, then 3 columns:
//   Quick Links + social | Get In Touch (address, phone, email) | Google map
import { Link } from 'react-router-dom'
import logoFooter from '../../assets/images/logo-footer.jpg'
import mailIcon from '../../assets/icons/mail.svg'
import mapIcon from '../../assets/icons/map.svg'
import phoneIcon from '../../assets/icons/phone.svg'

// ---- CONTACT DETAILS (edit here) ----
const contact = {
  address: 'HR Bridge, CareerBasket Services Pvt. Ltd., Old No. 12, New No. 39, Apeejay Business Centre, Haddows Road, Thousand Lights West, Nungambakkam, Chennai – 600006, Tamil Nadu, India.',
  phone: '+91 9791884755',
  phoneHref: 'tel:+919791884755',
  email: 'nivetha@hrbridge.in',
  linkedin: 'https://www.linkedin.com/company/hr-bridgecbs',
  instagram: 'https://www.instagram.com/hrbridge_official',
  mapEmbed: 'https://maps.google.com/maps?q=CareerBasket%20Services%20Pvt.%20Ltd.%2C%20Apeejay%20Business%20Centre%2C%20Haddows%20Road%2C%20Nungambakkam%2C%20Chennai&t=m&z=15&output=embed&iwloc=near',
}

const quick = [
  ['Home', '/'], ['Services', '/#services'], ['Industries', '/#industries'], ['About', '/#about'],
  ['Current Openings', '/current-openings'], ['FAQ', '/#faq'], ['Contact Us', '/#enquiry-form'],
]

export default function Footer() {
  return (
    <footer className="footer">
      <div className="container">
        <img className="footer-logo" src={logoFooter} alt="HR Bridge" />

        <div className="footer-grid">
          {/* column 1 */}
          <div>
            <h4 className="footer-h">Quick Links</h4>
            <ul className="footer-links">
              {quick.map(([label, to]) => <li key={label}><Link to={to}>{label}</Link></li>)}
            </ul>
            <div className="social">
              <a href={contact.linkedin} target="_blank" rel="noreferrer" aria-label="LinkedIn">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor"><path d="M4.98 3.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5zM3 9.75h4V21H3zM9.5 9.75h3.8v1.6h.05c.55-1 1.9-1.9 3.9-1.9 4.1 0 4.75 2.6 4.75 6V21h-4v-4.9c0-1.2 0-2.7-1.7-2.7s-1.9 1.3-1.9 2.6V21h-4z" /></svg>
              </a>
              <a href={contact.instagram} target="_blank" rel="noreferrer" aria-label="Instagram">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="3" width="18" height="18" rx="5" /><circle cx="12" cy="12" r="4" /><circle cx="17.5" cy="6.5" r=".8" fill="currentColor" /></svg>
              </a>
            </div>
          </div>

          {/* column 2 */}
          <div>
            <h4 className="footer-h">Get In Touch</h4>
            <div className="contact-row">
              <img src={mapIcon} alt="" />
              <div><h5>Office Address</h5><a
                href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(contact.address)}`} target="_blank" rel="noopener noreferrer">{contact.address}</a></div>
            </div>
            <div className="contact-row">
              <img src={phoneIcon} alt="" />
              <div><h5>Phone Number</h5><a href={contact.phoneHref}>{contact.phone}</a></div>
            </div>
            <div className="contact-row">
              <img src={mailIcon} alt="" />
              <div><h5>Email Address</h5><a href={`mailto:${contact.email}`}>{contact.email}</a></div>
            </div>
          </div>

          {/* column 3 */}
          <iframe className="footer-map" title="HR Bridge office location" src={contact.mapEmbed} loading="lazy" referrerPolicy="no-referrer-when-downgrade" />
        </div>

        <div className="footer-bottom">
          <p><b>© 2026 HR BRIDGE. All Rights Reserved &nbsp;|&nbsp; <Link to="/terms-conditions">Terms &amp; Conditions</Link></b></p>
          <p className="built">HR Bridge is built and operated by <a href="https://careerbaskets.com/" target="_blank" rel="noreferrer">Careerbasket Services Private Limited.</a></p>
        </div>
      </div>
    </footer>
  )
}
