import type { Resume } from "./api";

/**
 * Sample content used ONLY to showcase format layouts when the visitor
 * has no resume content of their own. Never scored, never exported, never
 * presented as the user's — every surface that shows it labels
 * "Sample preview". (Formats are the one place mock data belongs:
 * layout over blank boxes.)
 *
 * Deliberately complete: contact + links, two roles, a project, skills,
 * education, a certification and languages — so every layout family
 * (single-column, sidebar rail, grid, banner) has every section to show.
 */
export const SAMPLE_RESUME: Resume = {
  name: "Asha Sharma",
  email: "asha.sharma@email.com",
  phone: "+91 90000 00001",
  location: "Pune, Maharashtra",
  linkedin: "https://www.linkedin.com/in/ashasharma",
  summary: "Product analyst with 4 years in fintech. Skilled in SQL, Python and stakeholder management.",
  skills: ["SQL", "Python", "dbt", "Tableau", "Agile"],
  experience: [
    {
      title: "Product Analyst",
      company: "PayQ",
      dates: "2021 to present",
      bullets: [
        "Led migration of reporting to dbt, cutting refresh time 60%",
        "Built dashboards used by 40+ stakeholders",
      ],
    },
    {
      title: "Data Analyst Intern",
      company: "Northwind Analytics",
      dates: "2020 to 2021",
      bullets: [
        "Shipped 12 SQL views the analytics team still uses every morning",
      ],
    },
  ],
  education: [{ degree: "B.Com", school: "Pune University", dates: "2019" }],
  projects: [
    {
      name: "Funnel drop-off dashboard",
      detail: "Event-level Tableau dashboard that traced signup drop-off to one slow step; activation rose 11%.",
    },
  ],
  certifications: ["dbt Analytics Engineering"],
  languages: ["English", "Hindi"],
  profiles: [{ network: "GitHub", handle: "asha-sharma", url: "https://github.com/asha-sharma" }],
} as Resume;

/** A blank draft is not content — empty name, no skills, no experience. */
export function hasResumeContent(resume: Resume | null | undefined): resume is Resume {
  if (!resume) return false;
  return Boolean(
    resume.name?.trim() ||
    resume.summary?.trim() ||
    (resume.skills?.length ?? 0) > 0 ||
    (resume.experience?.length ?? 0) > 0,
  );
}

export function resumeFingerprint(resume: Resume): string {
  const text = JSON.stringify(resume);
  let hash = 5381;
  for (let i = 0; i < text.length; i++) {
    hash = ((hash << 5) + hash + text.charCodeAt(i)) >>> 0;
  }
  return hash.toString(36);
}

/** True when the resume is the built-in sample byte-for-byte. Sample content
 * showcases formats; it must never count as the user's own progress. */
export function isSampleResume(resume: Resume | null | undefined): boolean {
  if (!resume) return false;
  try {
    return resumeFingerprint(resume) === resumeFingerprint(SAMPLE_RESUME);
  } catch {
    return false;
  }
}
