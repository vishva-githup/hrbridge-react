// DECORATIVE SHAPES (the yellow / pink / blue bars and circles in the design).
// They float gently up and down. Position each one with CSS classes in home.css.
export default function Decor({ src, className = '', float = true }: { src: string; className?: string; float?: boolean }) {
  return <img src={src} alt="" aria-hidden="true" className={`decor ${float ? 'decor-float' : ''} ${className}`} />
}
