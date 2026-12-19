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

/** A blank draft is not content — every section counts, checked substantively
 * (an array of empty strings from a blank add is still blank). */
export function hasResumeContent(resume: Resume | null | undefined): resume is Resume {
  if (!resume) return false;
  const text = (s?: string | null) => Boolean(s?.trim());
  const list = (arr?: string[] | null) => (arr ?? []).some((s) => text(s));
  return Boolean(
    text(resume.name) || text(resume.email) || text(resume.phone) || text(resume.location) ||
    text(resume.linkedin) || text(resume.website) || text(resume.summary) ||
    list(resume.skills) ||
    (resume.experience ?? []).some((j) => text(j.title) || text(j.company) || (j.bullets ?? []).some((b) => text(b))) ||
    (resume.education ?? []).some((e) => text(e.degree) || text(e.school)) ||
    (resume.projects ?? []).some((p) => text(p.name) || text(p.detail)) ||
    (resume.publications ?? []).some((p) => text(p.title) || text(p.venue)) ||
    list(resume.certifications) || list(resume.courses) || list(resume.awards) || list(resume.languages) ||
    (resume.profiles ?? []).some((p) => text(p.handle) || text(p.url)),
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

/** Canonical substantive projection for sample detection. Saved data passes
 * through normalizeResume (which adds photo/list_style/etc.), so a raw
 * byte fingerprint could never match a saved sample. Comparing only the
 * substantive fields, in fixed order, with markup stripped, matches the
 * sample however it was round-tripped. */
function sampleKey(r: Resume): string {
  const plain = (s?: string | null) => (s ?? "").replace(/<[^>]*>/g, "").trim();
  const strings = (arr?: string[] | null) => (arr ?? []).map(plain).filter(Boolean);
  return JSON.stringify({
    name: plain(r.name), email: plain(r.email), phone: plain(r.phone), location: plain(r.location),
    linkedin: plain(r.linkedin), summary: plain(r.summary),
    skills: strings(r.skills),
    experience: (r.experience ?? []).map((j) => ({
      t: plain(j.title), c: plain(j.company), d: plain(j.dates), b: strings(j.bullets),
    })),
    education: (r.education ?? []).map((e) => ({ t: plain(e.degree), c: plain(e.school), d: plain(e.dates) })),
    projects: (r.projects ?? []).map((p) => ({ n: plain(p.name), d: plain(p.detail) })),
    publications: (r.publications ?? []).map((p) => ({ t: plain(p.title), v: plain(p.venue), y: plain(p.year), u: plain(p.url) })),
    certifications: strings(r.certifications), courses: strings(r.courses),
    awards: strings(r.awards), languages: strings(r.languages),
    profiles: (r.profiles ?? []).map((p) => ({ n: p.network ?? "", h: plain(p.handle), u: plain(p.url) })),
  });
}

/** True when the resume is the built-in sample, however it was saved or
 * normalized. Sample content showcases formats; it must never count as the
 * user's own progress. */
export function isSampleResume(resume: Resume | null | undefined): boolean {
  if (!resume) return false;
  try {
    return sampleKey(resume) === sampleKey(SAMPLE_RESUME);
  } catch {
    return false;
  }
}
