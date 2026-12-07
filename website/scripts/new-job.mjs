// Creates a new job file with the NEXT job code.
// Usage:  npm run new:job -- "Sales Manager"
import fs from 'node:fs'
import path from 'node:path'

const title = process.argv.slice(2).join(' ').trim()
if (!title) {
  console.log('Please give a job title.\nExample: npm run new:job -- "Sales Manager"')
  process.exit(1)
}

const dir = path.join('src', 'data', 'jobs')
// find the highest HRB code already used
let max = 1000
for (const f of fs.readdirSync(dir)) {
  if (f.startsWith('_') || f === 'index.ts') continue
  const m = fs.readFileSync(path.join(dir, f), 'utf8').match(/code:\s*'HRB(\d+)'/)
  if (m) max = Math.max(max, Number(m[1]))
}
const code = `HRB${max + 1}`
const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
const file = path.join(dir, `${code.toLowerCase()}-${slug}.ts`)
const today = new Date().toISOString().slice(0, 10)
const safeTitle = title.replace(/\\/g, '\\\\').replace(/'/g, "\\'")

fs.writeFileSync(file, `// ${title} (${code}). To remove this job, delete this file.
// Fill in the values below. All allowed options are listed in _TEMPLATE.ts
import { defineJob } from '../../helpers/defineJob'

export default defineJob({
  code: '${code}',
  title: '${safeTitle}',
  category: 'technology', // technology | bfsi | real-estate-construction | healthcare-pharma | consumer-retail | education-edtech | manufacturing-engineering | media-entertainment
  location: 'Chennai',
  experience: '2-4 years', // or 'Freshers Can Apply'
  jobType: 'Full-Time', // Full-Time | Part-Time | Remote | Internship | Contract | Freelance
  salary: 30000, // per month
  skills: ['Skill One', 'Skill Two'],
  // department: 'Sales',
  // applyEmail: 'hr@example.com', // shows a "How to Apply" line
  // icon: 'Python-Developer', // optional: a file name from src/assets/job-icons (without the trailing "1.svg")
  // about: 'Write the job description here.',
  // responsibilities: ['First responsibility', 'Second responsibility'],
  // qualifications: ['First requirement', 'Second requirement'],
  postedDate: '${today}',
})
`)
console.log(`Created ${file}\nJob code: ${code}\nOpen the file, change the values, save. The site updates by itself.`)
