// The round "REGISTER NOW" badge used in the About section.
// HOW IT IS BUILT (so you can restyle it):
//   .badge          the button (size, position)           -> desktop.css  "REGISTER NOW BADGE"
//   .badge-text     the white circle + curved text. THIS part spins.
//   .badge-core     the 2 thin rings + arrow in the middle. This part stays still, outer ring pulses softly.
// Change colour:  --badge-color in desktop.css.   Change speed:  animation time of .badge-text.
export default function RegisterBadge({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" className="badge" aria-label="Register now" onClick={onClick}>
      <svg className="badge-text" viewBox="0 0 200 200" aria-hidden="true">
        <defs>
          {/* a circle path (radius 64) that the text is written along */}
          <path id="badgeCircle" d="M100,100 m-64,0 a64,64 0 1,1 128,0 a64,64 0 1,1 -128,0" />
        </defs>
        <circle cx="100" cy="100" r="100" fill="#fff" />
        <text>
          <textPath href="#badgeCircle" textLength="396">REGISTER NOW • REGISTER NOW •</textPath>
        </text>
      </svg>

      <span className="badge-core" aria-hidden="true">
        <i className="badge-ring badge-ring-outer" />
        <i className="badge-ring badge-ring-inner" />
        <svg className="badge-arrow" width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M6 18L18 6M8 6h10v10" />
        </svg>
      </span>
    </button>
  )
}
