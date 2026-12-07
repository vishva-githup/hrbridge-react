import { hasResumeContent, isSampleResume, resumeFingerprint } from "./sample";

import { blankAISettings, normalizeResume, nowIso } from "./api-models";
import type { AISettings, FieldMemory, FlowProgress, LibraryDoc, MemoryKind, Milestone, Resume, ResumeVersion, TrackerItem } from "./api-types";

const MILESTONES_KEY = "hrbridge.milestones.v2";

interface MilestoneMark {
  at: number;
  fp: string;
}

const MEMORY_CAPS: Record<MemoryKind, number> = {
  title: 30,
  company: 30,
  skill: 100,
  school: 30,
  degree: 30,
  location: 30,
};

function pushUnique(list: string[], value: string, cap: number): string[] {
  const clean = value.trim();
  if (!clean) return list;
  const rest = list.filter((v) => v.toLowerCase() !== clean.toLowerCase());
  return [clean, ...rest].slice(0, cap);
}

/** Remember every distinct value the user typed so new resumes offer them as dropdown options. */
export function getMemory(kind: MemoryKind): string[] {
  return loadMemory()[kind];
}

/** Remember one typed value so its field offers it as a dropdown option next time. */
export function signedIn(): boolean {
  return getToken().length > 10;
}

export function markMilestone(kind: Milestone, fp: string): void {
  try {
    const raw = window.localStorage.getItem(MILESTONES_KEY);
    const parsed = raw ? (JSON.parse(raw) as Record<string, MilestoneMark>) : {};
    parsed[kind] = { at: Date.now(), fp };
    window.localStorage.setItem(MILESTONES_KEY, JSON.stringify(parsed));
  } catch {
    /* storage unavailable — progress simply stays unmarked */
  }
}

export function flowProgress(): FlowProgress {
  const empty = { upload: false, score: false, edit: false, design: false };
  try {
    const stored = loadLocal();
    const resume = stored?.resume;
    if (!resume || !hasResumeContent(resume) || isSampleResume(resume)) return empty;
    const fp = resumeFingerprint(resume);
    const raw = window.localStorage.getItem(MILESTONES_KEY);
    const parsed = raw ? (JSON.parse(raw) as Record<string, MilestoneMark>) : {};
    const hit = (kind: Milestone) => {
      const mark = parsed[kind];
      return !!mark && typeof mark.fp === "string" && mark.fp === fp;
    };
    const upload = true;
    const score = hit("scored") && Boolean(stored?.jd);
    const edit = hit("edited");
    const design = hit("designed");
    return { upload, score, edit, design };
  } catch {
    return empty;
  }
}

export function furthestStage(): number {
  const progress = flowProgress();
  if (progress.design) return 4;
  if (progress.edit) return 3;
  if (progress.score) return 2;
  if (progress.upload) return 1;
  return 0;
}

/** Fill gaps so resumes parsed before new fields existed still edit cleanly. */
const VERSIONS_KEY = "resume-builder.versions";
const TRACKER_KEY = "resume-builder.tracker";

export function listTracker(): TrackerItem[] {
  try {
    const raw = localStorage.getItem(TRACKER_KEY);
    const parsed = raw ? (JSON.parse(raw) as TrackerItem[]) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveTracker(items: TrackerItem[]) {
  try {
    localStorage.setItem(TRACKER_KEY, JSON.stringify(items.slice(0, 100)));
  } catch {
    /* private mode */
  }
}

export function listVersions(): ResumeVersion[] {
  try {
    const raw = localStorage.getItem(VERSIONS_KEY);
    const parsed = raw ? (JSON.parse(raw) as ResumeVersion[]) : [];
    return Array.isArray(parsed) ? parsed.slice(0, 20) : [];
  } catch {
    return [];
  }
}

export function snapshotVersion(resume: Resume, label: string): ResumeVersion[] {
  const entry: ResumeVersion = {
    id: Math.random().toString(36).slice(2) + Date.now().toString(36),
    saved_at: new Date().toISOString(),
    label: label.slice(0, 80) || "Snapshot",
    resume,
  };
  try {
    const next = [entry, ...listVersions()].slice(0, 20);
    localStorage.setItem(VERSIONS_KEY, JSON.stringify(next));
    return next;
  } catch {
    return [entry];
  }
}

const RESUME_KEY = "resume-builder.resume";
const JD_KEY = "resume-builder.jd";
const COMPANY_KEY = "resume-builder.company";
const ROLE_KEY = "resume-builder.role";
const SAVED_AT_KEY = "resume-builder.saved_at";
const FORMAT_CHOICE_KEY = "resume-builder.format";
const AI_KEY = "hrbridge.ai_settings";
const LIB_KEY = "hrbridge.library";
const TOKEN_KEY = "hrbridge.auth_token";
const MEMORY_KEY = "hrbridge.field_memory";

export function loadMemory(): FieldMemory {
  const blank: FieldMemory = { title: [], company: [], skill: [], school: [], degree: [], location: [] };
  try {
    const raw = localStorage.getItem(MEMORY_KEY);
    if (!raw) return blank;
    const parsed = JSON.parse(raw) as Partial<Record<MemoryKind, unknown>>;
    const next = { ...blank };
    (Object.keys(next) as MemoryKind[]).forEach((kind) => {
      const values = parsed[kind];
      if (Array.isArray(values)) {
        next[kind] = values.filter((v): v is string => typeof v === "string" && v.trim().length > 0).slice(0, MEMORY_CAPS[kind]);
      }
    });
    return next;
  } catch {
    return blank;
  }
}

export function rememberResume(resume: Resume): FieldMemory {
  try {
    const memory = loadMemory();
    resume.experience.forEach((job) => {
      if (job.title.trim()) memory.title = pushUnique(memory.title, job.title, MEMORY_CAPS.title);
      if (job.company.trim()) memory.company = pushUnique(memory.company, job.company, MEMORY_CAPS.company);
    });
    resume.skills.forEach((s) => {
      memory.skill = pushUnique(memory.skill, s, MEMORY_CAPS.skill);
    });
    resume.education.forEach((edu) => {
      if (edu.school.trim()) memory.school = pushUnique(memory.school, edu.school, MEMORY_CAPS.school);
      if (edu.degree.trim()) memory.degree = pushUnique(memory.degree, edu.degree, MEMORY_CAPS.degree);
    });
    if (resume.location.trim()) memory.location = pushUnique(memory.location, resume.location, MEMORY_CAPS.location);
    localStorage.setItem(MEMORY_KEY, JSON.stringify(memory));
    return memory;
  } catch {
    return loadMemory();
  }
}

export function rememberValue(kind: MemoryKind, value: string): void {
  try {
    const memory = loadMemory();
    memory[kind] = pushUnique(memory[kind], value, MEMORY_CAPS[kind]);
    localStorage.setItem(MEMORY_KEY, JSON.stringify(memory));
  } catch {
    /* private mode */
  }
}

export function clearMemory(): void {
  try {
    localStorage.removeItem(MEMORY_KEY);
  } catch {
    /* private mode */
  }
}

export function getToken(): string {
  try {
    return localStorage.getItem(TOKEN_KEY) ?? "";
  } catch {
    return "";
  }
}

export function setToken(token: string) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    /* private mode */
  }
}

export function loadAISettings(): AISettings {
  try {
    const raw = localStorage.getItem(AI_KEY);
    if (!raw) return blankAISettings();
    const parsed = JSON.parse(raw) as Partial<AISettings> & { api_key?: string; base_url?: string };
    return { provider: parsed.provider ?? "none", model: parsed.model ?? "" };
  } catch {
    return blankAISettings();
  }
}

/** Which provider the workspace should use for an AI call.
 *
 * "auto" means the user never picked one: the server then uses whichever
 * provider the admin has enabled (and falls back to built-in rules when
 * none is). An explicit choice — including "none" for built-in rules — is
 * always honoured. */
export function selectedAIProvider(): string {
  try {
    const raw = localStorage.getItem(AI_KEY);
    if (!raw) return "auto";
    const parsed = JSON.parse(raw) as Partial<AISettings>;
    return parsed.provider ?? "auto";
  } catch {
    return "auto";
  }
}

export function saveAISettings(s: AISettings) {
  try {
    localStorage.setItem(AI_KEY, JSON.stringify({ provider: s.provider, model: s.model ?? "" }));
  } catch {
    /* private mode */
  }
}

export function listLibrary(): LibraryDoc[] {
  try {
    const raw = localStorage.getItem(LIB_KEY);
    const parsed = raw ? (JSON.parse(raw) as LibraryDoc[]) : [];
    return Array.isArray(parsed) ? parsed.slice(0, 50) : [];
  } catch {
    return [];
  }
}

export function saveToLibrary(doc: LibraryDoc): LibraryDoc[] {
  try {
    const next = [doc, ...listLibrary().filter((d) => d.id !== doc.id)].slice(0, 50);
    localStorage.setItem(LIB_KEY, JSON.stringify(next));
    return next;
  } catch {
    return [doc];
  }
}

export function deleteFromLibrary(id: string): LibraryDoc[] {
  const next = listLibrary().filter((d) => d.id !== id);
  try {
    localStorage.setItem(LIB_KEY, JSON.stringify(next));
  } catch {
    /* ignore */
  }
  return next;
}

export function saveLocal(resume: Resume, jd: string, company = "", role = "") {
  try {
    localStorage.setItem(RESUME_KEY, JSON.stringify(resume));
    localStorage.setItem(JD_KEY, jd);
    localStorage.setItem(COMPANY_KEY, company);
    localStorage.setItem(ROLE_KEY, role);
    localStorage.setItem(SAVED_AT_KEY, nowIso());
  } catch {
    /* private mode: the page still works, it just forgets on reload */
  }
}

export function clearLocal() {
  try {
    localStorage.removeItem(RESUME_KEY);
    localStorage.removeItem(JD_KEY);
    localStorage.removeItem(COMPANY_KEY);
    localStorage.removeItem(ROLE_KEY);
    localStorage.removeItem(SAVED_AT_KEY);
  } catch {
    /* ignore */
  }
}

export function patchResumeSkills(skills: string[]) {
  try {
    const raw = localStorage.getItem(RESUME_KEY);
    const resume = raw ? (JSON.parse(raw) as Resume) : null;
    if (!resume) return;
    localStorage.setItem(RESUME_KEY, JSON.stringify({ ...resume, skills }));
  } catch {
    /* ignore */
  }
}

export function loadLocal(): { resume: Resume | null; jd: string; company: string; role: string; saved_at: string } {
  try {
    const raw = localStorage.getItem(RESUME_KEY);
    return {
      resume: raw ? normalizeResume(JSON.parse(raw) as Partial<Resume>) : null,
      jd: localStorage.getItem(JD_KEY) ?? "",
      company: localStorage.getItem(COMPANY_KEY) ?? "",
      role: localStorage.getItem(ROLE_KEY) ?? "",
      saved_at: localStorage.getItem(SAVED_AT_KEY) ?? "",
    };
  } catch {
    return { resume: null, jd: "", company: "", role: "", saved_at: "" };
  }
}

/** One-shot handoff: the preview's "Use this format" stores the choice so
 * the builder (or the editor-then-builder path) opens with it preselected.
 * Consumed on use — it must never override future recommendations. */
export function saveFormatChoice(formatId: string) {
  try {
    localStorage.setItem(FORMAT_CHOICE_KEY, formatId);
  } catch {
    /* ignore */
  }
}

export function takeFormatChoice(valid: (id: string) => boolean): string | null {
  try {
    const id = localStorage.getItem(FORMAT_CHOICE_KEY);
    if (id && valid(id)) {
      localStorage.removeItem(FORMAT_CHOICE_KEY);
      return id;
    }
    return null;
  } catch {
    return null;
  }
}

/** Non-consuming read of the saved format choice (share page tags the story
 * with the author's format without stealing the builder handoff). */
export function peekFormatChoice(): string | null {
  try {
    return localStorage.getItem(FORMAT_CHOICE_KEY);
  } catch {
    return null;
  }
}
