// JOB TEMPLATE (ignored by the site because the file name starts with "_").
// HOW TO ADD A JOB:
//   Easiest:  npm run new:job -- "Sales Manager"   (creates a ready file with the next code)
//   Manual:   copy this file, rename it like  hrb1051-sales-manager.ts,  then edit the values.
// HOW TO REMOVE A JOB: delete its file (or add  active: false  to hide it).
import { defineJob } from '../../helpers/defineJob'

export default defineJob({
  // ---------- REQUIRED ----------
  code: 'HRB1000', // must be unique
  title: 'Job Title Here',
  category: 'technology', // technology | bfsi | real-estate-construction | healthcare-pharma | consumer-retail | education-edtech | manufacturing-engineering | media-entertainment
  location: 'Chennai',
  experience: '2-4 years', // or 'Freshers Can Apply'
  jobType: 'Full-Time', // Full-Time | Part-Time | Remote | Internship | Contract | Freelance
  salary: 30000, // per month
  skills: ['Skill One', 'Skill Two', 'Skill Three'],

  // ---------- OPTIONAL (delete any line you do not need) ----------
  department: 'Engineering', // shows in the "More Details" box
  applyEmail: 'hr@example.com', // shows a "How to Apply" line (delete if not needed)
  icon: 'Python-Developer', // name of a file in src/assets/job-icons, without the trailing "1.svg"
  // The next 3 lines go into the "More Details" box. Leave them out to hide that box.
  level: 'Mid level',
  workMode: 'Work From Office', // Work From Office | Work From Home | Hybrid
  openings: 2,
  postedDate: '2026-12-02', // YYYY-MM-DD (newest shows first)
  about: 'Write the job description paragraph here.',
  responsibilities: ['First responsibility', 'Second responsibility', 'Third responsibility'], // "Key Responsibilities"
  qualifications: ['First requirement', 'Second requirement'], // "Required Qualifications & Skills"
  // shift: 'Day Shift',
  // priority: 'High',
  // hiringType: 'Permanent',
  // shiftTiming: '09:00 - 18:00',
  // ageRange: '21 - 45 years',
  // minQualification: 'Graduation',
  // gender: 'Any Gender',
  // preferredCourses: 'B.E / B.Tech',
  // noticePeriod: 'Immediate Joiner',
  // languages: 'Tamil, English',
  // pincode: '600001',
  // additionalPayout: 'Incentives up to 15,000',
  // benefits: 'PF, ESI',
  // active: false, // hides the job without deleting it
})
