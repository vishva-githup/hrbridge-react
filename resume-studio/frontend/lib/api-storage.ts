import { hasResumeContent, isSampleResume, resumeFingerprint } from "./sample";

import { blankAISettings, normalizeResume, nowIso } from "./api-models";
import type { AISettings, DesignMetadata, FieldMemory, FlowProgress, LibraryDoc, MemoryKind, Milestone, Resume, ResumeVersion, TrackerItem } from "./api-types";

const MILESTONES_KEY = "hrbridge.milestones.v2";
const VERSIONS_KEY = "resume-builder.versions";
const TRACKER_KEY = "resume-builder.tracker";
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
const EDITOR_UI_KEY = "hrbridge.editor_ui";
const EDITOR_LIBRARY_ID_KEY = "hrbridge.editor_library_id";
const EDITOR_ORDER_KEY = "hrbridge.editor_order";
const EDITOR_BLUEPRINT_KEY = "hrbridge.editor_blueprint";
const WORKSPACE_OWNER_KEY = "hrbridge.workspace_owner.v1";
const LEGACY_OWNER_KEY = "hrbridge.workspace_legacy_owner.v1";
const WORKSPACE_EVENT = "hrbridge:workspace-changed";

/** These keys predate account namespacing. They remain as mirrors for the
 * active account because the editor reads some of them directly. Canonical
 * data lives under hrbridge.user.<id>.* and is never read for another user. */
const WORKSPACE_KEYS = [
  MILESTONES_KEY,
  VERSIONS_KEY,
  TRACKER_KEY,
  RESUME_KEY,
  JD_KEY,
  COMPANY_KEY,
  ROLE_KEY,
  SAVED_AT_KEY,
  FORMAT_CHOICE_KEY,
  AI_KEY,
  LIB_KEY,
  MEMORY_KEY,
  EDITOR_UI_KEY,
  EDITOR_LIBRARY_ID_KEY,
  EDITOR_ORDER_KEY,
  EDITOR_BLUEPRINT_KEY,
] as const;

const EDITOR_MIRROR_KEYS = [EDITOR_UI_KEY, EDITOR_LIBRARY_ID_KEY, EDITOR_ORDER_KEY, EDITOR_BLUEPRINT_KEY] as const;
const WORKING_KEYS = [RESUME_KEY, JD_KEY, COMPANY_KEY, ROLE_KEY, SAVED_AT_KEY] as const;

export interface StorageWriteResult {
  ok: boolean;
  error?: string;
}

export type EditorUiPreferences = DesignMetadata;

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

function storage(): Storage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function ownerId(): string {
  try {
    return storage()?.getItem(WORKSPACE_OWNER_KEY) ?? "";
  } catch {
    return "";
  }
}

function legacyOwnerId(): string {
  try {
    return storage()?.getItem(LEGACY_OWNER_KEY) ?? "";
  } catch {
    return "";
  }
}

function scopedKey(owner: string, base: string): string {
  return `hrbridge.user.${encodeURIComponent(owner)}.${base}`;
}

function readWorkspaceKey(base: string): string | null {
  const store = storage();
  if (!store) return null;
  const owner = ownerId();
  if (owner) return store.getItem(scopedKey(owner, base));
  // Once legacy data has an owner, an unbound read must not expose it to a
  // signed-out visitor or a different account waiting for auth to settle.
  if (legacyOwnerId()) return null;
  return store.getItem(base);
}

function writeWorkspaceKey(base: string, value: string): void {
  const store = storage();
  if (!store) throw new Error("Browser storage is unavailable.");
  const owner = ownerId();
  if (owner) store.setItem(scopedKey(owner, base), value);
  else if (legacyOwnerId()) throw new Error("No account workspace is active. Sign in again before saving.");
  // Compatibility mirror for older surfaces and the untouched editor.
  store.setItem(base, value);
}

function removeWorkspaceKey(base: string): void {
  const store = storage();
  if (!store) return;
  const owner = ownerId();
  if (owner) store.removeItem(scopedKey(owner, base));
  store.removeItem(base);
}

function failure(err: unknown, fallback: string): StorageWriteResult {
  return { ok: false, error: err instanceof Error && err.message ? err.message : fallback };
}

function announceWorkspaceChange(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(WORKSPACE_EVENT));
}

function clearUnscopedWorkspace(): void {
  const store = storage();
  if (!store) return;
  WORKSPACE_KEYS.forEach((key) => store.removeItem(key));
}

/** Capture preferences which the editor still writes to legacy keys itself. */
function captureEditorMirrors(owner: string): void {
  const store = storage();
  if (!store || !owner) return;
  EDITOR_MIRROR_KEYS.forEach((key) => {
    const value = store.getItem(key);
    if (value === null) store.removeItem(scopedKey(owner, key));
    else store.setItem(scopedKey(owner, key), value);
  });
}

/**
 * Bind the browser workspace to the authenticated user. The first account to
 * use an old, unscoped workspace claims it once and is recorded as its legacy
 * owner. Later accounts start from their own namespace (or an empty one),
 * never from that legacy data. Existing namespaced work is not overwritten.
 */
export function bindWorkspaceToUser(userId: string): StorageWriteResult {
  const owner = userId.trim();
  if (!owner) return { ok: false, error: "Cannot bind a workspace without an account id." };
  const store = storage();
  if (!store) return { ok: false, error: "Browser storage is unavailable." };
  try {
    const previous = ownerId();
    if (previous === owner) {
      captureEditorMirrors(owner);
      return { ok: true };
    }
    if (previous) captureEditorMirrors(previous);

    const legacyOwner = legacyOwnerId();
    const hasLegacy = !previous && WORKSPACE_KEYS.some((key) => store.getItem(key) !== null);
    if (hasLegacy && (!legacyOwner || legacyOwner === owner)) {
      if (!legacyOwner) store.setItem(LEGACY_OWNER_KEY, owner);
      WORKSPACE_KEYS.forEach((key) => {
        const legacy = store.getItem(key);
        const scoped = scopedKey(owner, key);
        // Migration is additive: an existing account namespace always wins.
        if (legacy !== null && store.getItem(scoped) === null) store.setItem(scoped, legacy);
      });
    }

    // Remove every active mirror before restoring this account. In particular,
    // a new account with no device data gets an empty workspace, not the last
    // account's draft/library/tracker.
    clearUnscopedWorkspace();
    WORKSPACE_KEYS.forEach((key) => {
      const value = store.getItem(scopedKey(owner, key));
      if (value !== null) store.setItem(key, value);
    });
    store.setItem(WORKSPACE_OWNER_KEY, owner);
    announceWorkspaceChange();
    return { ok: true };
  } catch (err) {
    return failure(err, "Could not bind this browser workspace to your account.");
  }
}

/** Hide the active account's legacy mirrors on signout/token replacement.
 * Namespaced work is retained and returns when that same account signs in. */
export function hideActiveWorkspace(): StorageWriteResult {
  const store = storage();
  if (!store) return { ok: true };
  const owner = ownerId();
  if (!owner) return { ok: true };
  try {
    captureEditorMirrors(owner);
    clearUnscopedWorkspace();
    store.removeItem(WORKSPACE_OWNER_KEY);
    announceWorkspaceChange();
    return { ok: true };
  } catch (err) {
    return failure(err, "The local workspace could not be hidden safely.");
  }
}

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

export function signedIn(): boolean {
  return getToken().length > 10;
}

/** First-party funnel beacon: milestones otherwise never leave the device,
 * so drop-off between upload, score, edit, and design is invisible
 * server-side. Fire-and-forget; failures are silent by design. */
export function beaconEvent(kind: Milestone | "export_print", fingerprint = ""): void {
  try {
    const tok = getToken();
    if (!tok) return;
    void fetch("/backend/events/milestone", {
      method: "POST",
      headers: { Authorization: `Bearer ${tok}`, "Content-Type": "application/json" },
      body: JSON.stringify({ kind, fingerprint }),
      keepalive: true,
    }).catch(() => {});
  } catch {
    /* beacon unavailable — progress stays device-local only */
  }
}

export function markMilestone(kind: Milestone, fp: string): void {
  try {
    const raw = readWorkspaceKey(MILESTONES_KEY);
    const parsed = raw ? (JSON.parse(raw) as Record<string, MilestoneMark>) : {};
    parsed[kind] = { at: Date.now(), fp };
    writeWorkspaceKey(MILESTONES_KEY, JSON.stringify(parsed));
  } catch {
    /* storage unavailable — progress simply stays unmarked */
  }
  beaconEvent(kind, fp);
}

export function flowProgress(): FlowProgress {
  const empty = { upload: false, score: false, edit: false, design: false };
  try {
    const stored = loadLocal();
    const resume = stored?.resume;
    if (!resume || !hasResumeContent(resume) || isSampleResume(resume)) return empty;
    const fp = resumeFingerprint(resume);
    const raw = readWorkspaceKey(MILESTONES_KEY);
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

export function listTracker(): TrackerItem[] {
  try {
    const raw = readWorkspaceKey(TRACKER_KEY);
    const parsed = raw ? (JSON.parse(raw) as TrackerItem[]) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveTracker(items: TrackerItem[]): StorageWriteResult {
  try {
    writeWorkspaceKey(TRACKER_KEY, JSON.stringify(items.slice(0, 100)));
    return { ok: true };
  } catch (err) {
    return failure(err, "Tracker changes could not be saved in this browser.");
  }
}

export function listVersions(): ResumeVersion[] {
  try {
    const raw = readWorkspaceKey(VERSIONS_KEY);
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
    writeWorkspaceKey(VERSIONS_KEY, JSON.stringify(next));
    return next;
  } catch {
    return [entry];
  }
}

export function loadMemory(): FieldMemory {
  const blank: FieldMemory = { title: [], company: [], skill: [], school: [], degree: [], location: [] };
  try {
    const raw = readWorkspaceKey(MEMORY_KEY);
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
    writeWorkspaceKey(MEMORY_KEY, JSON.stringify(memory));
    return memory;
  } catch {
    return loadMemory();
  }
}

export function rememberValue(kind: MemoryKind, value: string): void {
  try {
    const memory = loadMemory();
    memory[kind] = pushUnique(memory[kind], value, MEMORY_CAPS[kind]);
    writeWorkspaceKey(MEMORY_KEY, JSON.stringify(memory));
  } catch {
    /* private mode */
  }
}

export function clearMemory(): void {
  try {
    removeWorkspaceKey(MEMORY_KEY);
  } catch {
    /* private mode */
  }
}

export function getToken(): string {
  try {
    return storage()?.getItem(TOKEN_KEY) ?? "";
  } catch {
    return "";
  }
}

/** Returns false when storage is blocked. Changing or clearing a session also
 * hides the previous active mirrors; canonical per-user work is never deleted. */
export function setToken(token: string): boolean {
  try {
    const store = storage();
    if (!store) return false;
    const previousToken = store.getItem(TOKEN_KEY) ?? "";
    if (!token || (previousToken !== token && ownerId())) hideActiveWorkspace();
    if (token) store.setItem(TOKEN_KEY, token);
    else store.removeItem(TOKEN_KEY);
    return true;
  } catch {
    return false;
  }
}

export function loadAISettings(): AISettings {
  try {
    const raw = readWorkspaceKey(AI_KEY);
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
    const raw = readWorkspaceKey(AI_KEY);
    if (!raw) return "auto";
    const parsed = JSON.parse(raw) as Partial<AISettings>;
    return parsed.provider ?? "auto";
  } catch {
    return "auto";
  }
}

export function saveAISettings(s: AISettings): StorageWriteResult {
  try {
    writeWorkspaceKey(AI_KEY, JSON.stringify({ provider: s.provider, model: s.model ?? "" }));
    return { ok: true };
  } catch (err) {
    return failure(err, "AI settings could not be saved in this browser.");
  }
}

export function listLibrary(): LibraryDoc[] {
  try {
    const raw = readWorkspaceKey(LIB_KEY);
    const parsed = raw ? (JSON.parse(raw) as LibraryDoc[]) : [];
    return Array.isArray(parsed) ? parsed.slice(0, 50) : [];
  } catch {
    return [];
  }
}

/** Save without silently evicting the oldest resume. At capacity a new id
 * fails explicitly; updating an existing id remains safe. Storage failures
 * throw so callers cannot show a false "Saved" state. */
export function saveToLibrary(doc: LibraryDoc): LibraryDoc[] {
  const current = listLibrary();
  const isNew = !current.some((d) => d.id === doc.id);
  if (isNew && current.length >= 50) {
    throw new Error("This device library is full (50 resumes). Delete a device copy or save to your account instead. No resumes were removed.");
  }
  const next = [doc, ...current.filter((d) => d.id !== doc.id)];
  try {
    writeWorkspaceKey(LIB_KEY, JSON.stringify(next));
    return next;
  } catch (err) {
    throw new Error(err instanceof Error && err.message
      ? `Could not save this resume to the device library: ${err.message}`
      : "Could not save this resume to the device library. Your previous library was kept.");
  }
}

export function deleteFromLibrary(id: string): LibraryDoc[] {
  const next = listLibrary().filter((d) => d.id !== id);
  writeWorkspaceKey(LIB_KEY, JSON.stringify(next));
  return next;
}

/** Persist the active working copy. The return value is backward-compatible
 * for callers which ignored void before, while allowing new callers to stop a
 * navigation and show a real failure instead of silently losing the handoff. */
export function saveLocal(resume: Resume, jd: string, company = "", role = ""): StorageWriteResult {
  try {
    writeWorkspaceKey(RESUME_KEY, JSON.stringify(resume));
    writeWorkspaceKey(JD_KEY, jd);
    writeWorkspaceKey(COMPANY_KEY, company);
    writeWorkspaceKey(ROLE_KEY, role);
    writeWorkspaceKey(SAVED_AT_KEY, nowIso());
    return { ok: true };
  } catch (err) {
    return failure(err, "This draft could not be saved in browser storage. Your previous saved draft may still be shown after a reload.");
  }
}

export function clearLocal(): StorageWriteResult {
  try {
    WORKING_KEYS.forEach((key) => removeWorkspaceKey(key));
    return { ok: true };
  } catch (err) {
    return failure(err, "The working draft could not be cleared.");
  }
}

export function patchResumeSkills(skills: string[]): StorageWriteResult {
  try {
    const raw = readWorkspaceKey(RESUME_KEY);
    const resume = raw ? (JSON.parse(raw) as Resume) : null;
    if (!resume) return { ok: false, error: "There is no working resume to update." };
    writeWorkspaceKey(RESUME_KEY, JSON.stringify({ ...resume, skills }));
    return { ok: true };
  } catch (err) {
    return failure(err, "Skills could not be saved in this browser.");
  }
}

export function loadLocal(): { resume: Resume | null; jd: string; company: string; role: string; saved_at: string } {
  try {
    const raw = readWorkspaceKey(RESUME_KEY);
    return {
      resume: raw ? normalizeResume(JSON.parse(raw) as Partial<Resume>) : null,
      jd: readWorkspaceKey(JD_KEY) ?? "",
      company: readWorkspaceKey(COMPANY_KEY) ?? "",
      role: readWorkspaceKey(ROLE_KEY) ?? "",
      saved_at: readWorkspaceKey(SAVED_AT_KEY) ?? "",
    };
  } catch {
    return { resume: null, jd: "", company: "", role: "", saved_at: "" };
  }
}

/** Editor preferences are mirrored because the editor owns its legacy key.
 * Prefer the active mirror so its latest direct writes are visible to helper
 * consumers too; bind/signout captures them into the account namespace. */
function readEditorMirror(key: string): string | null {
  const store = storage();
  const owner = ownerId();
  if (store && owner) return store.getItem(key) ?? store.getItem(scopedKey(owner, key));
  return readWorkspaceKey(key);
}

export function loadEditorUiPrefs(): EditorUiPreferences {
  try {
    const raw = readEditorMirror(EDITOR_UI_KEY);
    const parsed = raw ? (JSON.parse(raw) as EditorUiPreferences) : {};
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export function saveEditorUiPrefs(patch: EditorUiPreferences): StorageWriteResult {
  try {
    const next = { ...loadEditorUiPrefs(), ...patch };
    writeWorkspaceKey(EDITOR_UI_KEY, JSON.stringify(next));
    return { ok: true };
  } catch (err) {
    return failure(err, "Your design choice could not be saved in this browser.");
  }
}

/** Set the library identity before opening an existing document in the editor. */
export function setEditorDocumentId(id: string): StorageWriteResult {
  if (!id) return clearEditorDocumentId();
  try {
    writeWorkspaceKey(EDITOR_LIBRARY_ID_KEY, id);
    return { ok: true };
  } catch (err) {
    return failure(err, "The editor document identity could not be saved.");
  }
}

/** Clear identity whenever upload/blank/sample starts a new working document,
 * preventing the editor's next Save from overwriting the previously open one. */
export function clearEditorDocumentId(): StorageWriteResult {
  try {
    removeWorkspaceKey(EDITOR_LIBRARY_ID_KEY);
    return { ok: true };
  } catch (err) {
    return failure(err, "The previous editor document identity could not be cleared.");
  }
}

// Descriptive aliases for integrations which do not use the legacy "library"
// terminology. Both operate on the exact key the existing editor reads.
export const setCurrentEditorDocumentId = setEditorDocumentId;
export const clearCurrentEditorDocumentId = clearEditorDocumentId;

/** One-shot handoff: the preview's "Use this format" stores the choice so
 * the builder (or the editor-then-builder path) opens with it preselected.
 * Consumed on use — it must never override future recommendations. */
export function saveFormatChoice(formatId: string): StorageWriteResult {
  try {
    writeWorkspaceKey(FORMAT_CHOICE_KEY, formatId);
    return { ok: true };
  } catch (err) {
    return failure(err, "The format choice could not be saved.");
  }
}

export function takeFormatChoice(valid: (id: string) => boolean): string | null {
  try {
    const id = readWorkspaceKey(FORMAT_CHOICE_KEY);
    if (id && valid(id)) {
      removeWorkspaceKey(FORMAT_CHOICE_KEY);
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
    return readWorkspaceKey(FORMAT_CHOICE_KEY);
  } catch {
    return null;
  }
}
