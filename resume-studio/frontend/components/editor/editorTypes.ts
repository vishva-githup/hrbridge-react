/** Shared editor section vocabulary: the eight editor sections, their
 * default order, the backend anchor mapping, and the hideable set.
 * Shared by the editor page and the extracted editor components. */

export const HIDEABLE_SECTIONS = [
  "summary", "skills", "experience", "projects", "education",
  "certs", "courses", "publications", "awards", "languages", "scholar",
];

/** One document block: title, status, hint, body, and a section mini menu. */
export type SectionKey = "contact" | "summary" | "skills" | "experience" | "education" | "projects" | "publications" | "more";
export const DEFAULT_ORDER: SectionKey[] = ["contact", "summary", "skills", "experience", "education", "projects", "publications", "more"];

/** Backend section keys (as rendered in the sheet's data-section anchors)
 * mapped onto the editor's eight sections. Scholar has no editor section
 * and gets no menu. */
export const BACKEND_TO_EDITOR: Record<string, SectionKey> = {
  summary: "summary",
  skills: "skills",
  experience: "experience",
  experience_federal: "experience",
  education: "education",
  projects: "projects",
  publications: "publications",
  certs: "more",
  courses: "more",
  awards: "more",
  languages: "more",
  contact: "contact",
};
