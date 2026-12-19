import type { AISettings, FormatRecipe, KnownNetwork, MemoryKind, Profile, Resume, TrackerStage } from "./api-types";

export const KNOWN_NETWORKS: KnownNetwork[] = [
  // Professional + academic proof first: the links recruiters actually open.
  { id: "LinkedIn", label: "LinkedIn", domain: "linkedin.com", placeholder: "username or linkedin.com/in/username" },
  { id: "GitHub", label: "GitHub", domain: "github.com", placeholder: "username or github.com/username" },
  { id: "Portfolio", label: "Portfolio / Website", domain: "", placeholder: "https://yourportfolio.com" },
  { id: "Google Scholar", label: "Google Scholar", domain: "scholar.google.com", placeholder: "Scholar user ID or profile URL" },
  { id: "ORCID", label: "ORCID", domain: "orcid.org", placeholder: "0000-0002-1825-0097" },
  // Social + video.
  { id: "YouTube", label: "YouTube", domain: "youtube.com", placeholder: "@channel or youtube.com/@channel" },
  { id: "Instagram", label: "Instagram", domain: "instagram.com", placeholder: "username or instagram.com/username" },
  { id: "TikTok", label: "TikTok", domain: "tiktok.com", placeholder: "@username or tiktok.com/@username" },
  { id: "Snapchat", label: "Snapchat", domain: "snapchat.com", placeholder: "@username or snapchat.com/add/username" },
  { id: "X", label: "X", domain: "x.com", placeholder: "username or x.com/username" },
  { id: "Facebook", label: "Facebook", domain: "facebook.com", placeholder: "username or facebook.com/username" },
  // Coding proof.
  { id: "LeetCode", label: "LeetCode", domain: "leetcode.com", placeholder: "username or leetcode.com/u/username" },
  { id: "HackerRank", label: "HackerRank", domain: "hackerrank.com", placeholder: "username or hackerrank.com/profile/username" },
  { id: "CodeChef", label: "CodeChef", domain: "codechef.com", placeholder: "username" },
  { id: "Codeforces", label: "Codeforces", domain: "codeforces.com", placeholder: "handle" },
  { id: "Kaggle", label: "Kaggle", domain: "kaggle.com", placeholder: "username" },
  { id: "Stack Overflow", label: "Stack Overflow", domain: "stackoverflow.com", placeholder: "user id or profile URL" },
  { id: "GitLab", label: "GitLab", domain: "gitlab.com", placeholder: "username" },
  // Creative portfolios.
  { id: "Dribbble", label: "Dribbble", domain: "dribbble.com", placeholder: "username (designers)" },
  { id: "Behance", label: "Behance", domain: "behance.net", placeholder: "username (designers)" },
  { id: "Other", label: "Other", domain: "", placeholder: "paste the full URL" },
];

/** Normalize a typed handle or URL into an absolute profile URL. */
export function profileUrl(network: string, value: string): string {
  const clean = value.trim();
  if (!clean) return "";
  if (/^https?:\/\//i.test(clean)) return clean;
  const known = KNOWN_NETWORKS.find((n) => n.id === network);
  if (!known || !known.domain) return clean.startsWith("www.") ? `https://${clean}` : clean;
  const handle = clean.replace(/^@/, "").replace(/^https?:\/\//i, "").replace(new RegExp(`^(www\\.)?${known.domain.replace(".", "\\.")}/`, "i"), "");
  let path = handle.replace(/^\/+/, "");
  if (!path) return "";
  // Networks whose bare handle is not the profile path need their prefix:
  // a LinkedIn username lives under /in/, Snapchat under /add/, and a
  // Scholar user ID under /citations?user=.
  if (known.id === "Snapchat" && !/^add\//i.test(path)) path = `add/${path}`;
  else if (known.id === "LinkedIn" && !/^(in|company|school|pub|showcase)\//i.test(path)) path = `in/${path}`;
  else if (known.id === "Google Scholar" && !/^citations\/?(\?|$)/i.test(path)) path = `citations?user=${path}`;
  return `https://${known.domain}/${path}`;
}

export const blankResume = (): Resume => ({
  name: "",
  email: "",
  phone: "",
  location: "",
  linkedin: "",
  website: "",
  summary: "",
  skills: [],
  experience: [],
  education: [],
  projects: [],
  publications: [],
  certifications: [],
  courses: [],
  awards: [],
  languages: [],
  google_scholar: "",
  orcid: "",
  photo: "",
  profiles: [],
  raw_text: "",
  sections_found: [],
});

/** Reusable career defaults, entered once in /profile. Mirrors backend Profile. */
export const blankProfile = (): Profile => ({
  phone: "",
  location: "",
  website: "",
  linkedin: "",
  summary: "",
  skills: [],
  experience: [],
  education: [],
  projects: [],
  certifications: [],
});

/** New resumes start from the profile: contact + summary + reusable blocks,
 * so the user types their history once and reuses it by default. */
export function blankResumeFromProfile(profile: Profile | null | undefined): Resume {
  const base = blankResume();
  if (!profile) return base;
  return {
    ...base,
    phone: profile.phone,
    location: profile.location,
    website: profile.website,
    linkedin: profile.linkedin,
    summary: profile.summary,
    skills: [...profile.skills],
    experience: profile.experience.map((e) => ({ ...e, bullets: [...e.bullets] })),
    education: profile.education.map((e) => ({ ...e })),
    projects: (profile.projects ?? []).map((p) => ({ ...p })),
    certifications: [...profile.certifications],
  };
}

/** Honest flow progress. Every mark is bound to the fingerprint of the exact
 * resume content that earned it — a score from last week's resume, another
 * device, or the built-in sample says nothing about today's draft, so none
 * of those count. Sample content never counts, period.
 *
 * The v2 key starts history over on purpose: v1 marks were timestamps with
 * no content binding, which is exactly the "checked with no resume" bug. */
export function normalizeResume(input: Partial<Resume> | null | undefined): Resume {  const base = blankResume();
  if (!input) return base;
  const profiles = Array.isArray((input as Resume).profiles)
    ? (input as Resume).profiles
        .filter((p) => p && (p.network || p.handle || p.url))
        .map((p) => ({ network: p.network ?? "", handle: p.handle ?? "", url: p.url ?? "" }))
        .slice(0, 12)
    : [];
  const experience = Array.isArray(input.experience)
    ? input.experience.map((j) => ({
        title: j?.title ?? "",
        company: j?.company ?? "",
        dates: j?.dates ?? "",
        bullets: Array.isArray(j?.bullets) ? j.bullets.map((b) => String(b ?? "")) : [],
        list_style: (j as { list_style?: string })?.list_style === "numbers" ? "numbers" as const : "bullets" as const,
      }))
    : [];
  return {
    ...base,
    ...input,
    experience,
    profiles,
    photo: typeof input.photo === "string" ? input.photo : "",
    skills: Array.isArray(input.skills) ? input.skills : [],
    education: Array.isArray(input.education) ? input.education : [],
    projects: Array.isArray(input.projects) ? input.projects : [],
    publications: Array.isArray(input.publications) ? input.publications : [],
    certifications: Array.isArray(input.certifications) ? input.certifications : [],
    courses: Array.isArray(input.courses) ? input.courses : [],
    awards: Array.isArray(input.awards) ? input.awards : [],
    languages: Array.isArray(input.languages) ? input.languages : [],
  };
}

export const SECTION_LABELS: Record<string, string> = {
  summary: "Summary",
  highlights: "Highlights",
  skills: "Skills",
  skills_grid: "Skills (grid)",
  experience: "Experience",
  experience_federal: "Experience (federal)",
  projects: "Projects",
  education: "Education",
  certs: "Certifications",
  courses: "Courses",
  publications: "Publications",
  awards: "Awards",
  languages: "Languages",
  scholar: "Research profiles",
};

export const DEFAULT_RECIPE: FormatRecipe = {
  layout: "classic",
  order: ["summary", "skills", "experience", "projects", "education", "certs", "publications", "awards", "languages"],
  skills_style: "chips",
  summary_title: "Professional Summary",
  compact: false,
};

export const TRACKER_STAGES: Array<{ key: TrackerStage; label: string }> = [
  { key: "applied", label: "Applied" },
  { key: "screening", label: "Screening" },
  { key: "interview", label: "Interview" },
  { key: "offer", label: "Offer" },
  { key: "rejected", label: "Rejected" },
];

/** Workspace-side AI choice (provider only). Keys live on the server —
 * users never see or supply them. Legacy browser-stored keys are ignored. */
export const blankAISettings = (): AISettings => ({ provider: "none", model: "" });

export function newLocalId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function nowIso(): string {
  return new Date().toISOString();
}

export function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

/** A date we can show without ever printing "Invalid Date". Empty input
 *  means "we don't know when" — say that instead of guessing. */
export function dateLabel(iso: string): string {
  if (!iso) return "date unknown";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "date unknown";
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

export function todayLabel(): string {
  return dateLabel(new Date().toISOString());
}

