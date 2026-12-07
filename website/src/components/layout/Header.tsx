// HEADER: logo + menu. Add or remove menu items in the `links` array.
import { useState } from 'react'
import { Link, NavLink } from 'react-router-dom'
import logo from '../../assets/images/logo.png'

const links = [
  { label: 'Home', to: '/' },
  { label: 'Services', to: '/#services' },
  { label: 'Industries', to: '/#industries' },
  { label: 'About', to: '/#about' },
  { label: 'Current Openings', to: '/current-openings' },
  { label: 'Blog', to: '/blog' },
  { label: 'Contact Us', to: '/#enquiry-form' },
]

export default function Header() {
  const [open, setOpen] = useState(false) // mobile menu

  return (
    <header className="header">
      <div className="header-inner">
        <Link to="/" className="logo" aria-label="HR Bridge home"><img src={logo} alt="HR Bridge" /></Link>
        <button className="burger" aria-label="Menu" aria-expanded={open} onClick={() => setOpen(!open)}>
          <span /><span /><span />
        </button>
        <nav className={open ? 'nav open' : 'nav'} onClick={() => setOpen(false)}>
          {links.map((l) => (
            // NavLink adds the class "active" for the current page
            <NavLink key={l.label} to={l.to} end={l.to === '/'}
              className={({ isActive }) => (isActive && !l.to.includes('#') ? 'active' : '')}>
              {l.label}
            </NavLink>
          ))}
        </nav>
      </div>
    </header>
  )
}
