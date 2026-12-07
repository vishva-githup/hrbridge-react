// Placeholder for the photos in the design. Put real images in /public/images
// and pass src="/images/team.jpg". Without src you just see a blue block.
export default function ImageBox({ src, alt = '', className = '' }: { src?: string; alt?: string; className?: string }) {
  return src
    ? <img className={`img-box ${className}`} src={src} alt={alt} loading="lazy" />
    : <div className={`img-box img-placeholder ${className}`} role="img" aria-label={alt || 'Image placeholder'} />
}
