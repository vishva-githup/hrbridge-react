// INDUSTRIES used in the Industry filter and in every job file.
// To add a new industry: add one line here (slug = used in job files, name = shown on the site).
export const categories = [
  { slug: 'technology', name: 'Technology' },
  { slug: 'bfsi', name: 'BFSI' },
  { slug: 'real-estate-construction', name: 'Real Estate & Construction' },
  { slug: 'healthcare-pharma', name: 'Healthcare & Pharma' },
  { slug: 'consumer-retail', name: 'Consumer / Retail' },
  { slug: 'education-edtech', name: 'Education & EdTech' },
  { slug: 'manufacturing-engineering', name: 'Manufacturing & Engineering' },
  { slug: 'media-entertainment', name: 'Media & Entertainment' },
] as const

// TypeScript type of all valid slugs. If you mistype a category in a job file, you get a red underline.
export type CategorySlug = (typeof categories)[number]['slug']
