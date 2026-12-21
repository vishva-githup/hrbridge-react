import { hasResumeContent, isSampleResume, resumeFingerprint } from "./sample";

const BASE = "";

function clientKey(): string {
  try {
    let key = localStorage.getItem("resume-builder.client_key");
    if (!key) {
      key = Math.random().toString(36).slice(2) + Date.now().toString(36);
      localStorage.setItem("resume-builder.client_key", key);
    }
    return key;
  } catch {
    return "";
  }
}

function authHeaders(): Record<string, string> {
  const key = typeof window === "undefined" ? "" : clientKey();
  const headers: Record<string, string> = key ? { "X-Client-Key": key } : {};
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
}

async function tokenAlive(): Promise<boolean | null> {
  try {
    const response = await fetch(`${BASE}/backend/auth/me`, {
      method: "GET",
      headers: { ...authHeaders() },
    });
    if (response.status === 401) return false;
    return response.ok;
  } catch {
    // Unreachable backend is inconclusive — never punish the user for it.
    return null;
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const unauthed = typeof window !== "undefined"
    && (window.location.pathname.startsWith("/login") || window.location.pathname.startsWith("/signup"));
  const isAuthCall = path.startsWith("/backend/auth/");
  const doFetch = () => fetch(`${BASE}${path}`, init);
  let response = await doFetch();
  // Auth endpoints manage their own errors (wrong password, taken email):
  // they must never trigger the global sign-in redirect.
  if (isAuthCall) {
    return parseResponse<T>(response);
  }
  if (response.status === 401 && !unauthed && !isAuthCall && typeof window !== "undefined") {
    // A single 401 proves nothing — race, stale tab, or a truly dead
    // token. Verify the session before moving the user anywhere.
    const alive = await tokenAlive();
    if (alive === false) {
      setToken("");
      window.location.replace(`${window.location.origin}/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`);
    } else if (alive === true) {
      response = await doFetch();
    }
    // alive === null (network down): fall through and surface the error in place.
  }
  return parseResponse<T>(response);
}

/** Error detail may be a string, a FastAPI validation array, or an object.
 * Flatten to readable text so users never see "[object Object]". */
function detailText(detail: unknown): string {
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail)) {
    const parts = detail.map((item) => {
      if (typeof item === "string") return item;
      if (item && typeof item === "object") {
        const rec = item as { msg?: unknown; message?: unknown; loc?: unknown };
        const msg = typeof rec.msg === "string" ? rec.msg : typeof rec.message === "string" ? rec.message : null;
        if (msg) {
          const loc = Array.isArray(rec.loc) ? rec.loc.filter((p) => typeof p === "string" || typeof p === "number").join(".") : "";
          return loc ? `${loc}: ${msg}` : msg;
        }
      }
      return "";
    }).filter(Boolean);
    return parts.join(" · ");
  }
  if (detail && typeof detail === "object") {
    const rec = detail as { message?: unknown; msg?: unknown };
    if (typeof rec.message === "string") return rec.message;
    if (typeof rec.msg === "string") return rec.msg;
  }
  return "";
}

async function parseResponse<T>(response: Response): Promise<T> {
  if (!response.ok) {
    let detail = `Request failed (${response.status})`;
    try {
      const payload = await response.json();
      const text = payload?.detail !== undefined ? detailText(payload.detail) : "";
      if (text) detail = text;
    } catch {
      /* keep default */
    }
    throw new Error(detail);
  }
  const contentType = response.headers.get("content-type") ?? "";
  if (contentType.includes("application/json")) return (await response.json()) as T;
  return (await response.blob()) as unknown as T;
}

function json(body: unknown): RequestInit {
  return {
    method: "POST",
    headers: { "Content-Type": "application/json", ...authHeaders() },
    body: JSON.stringify(body),
  };
}

export const api = {
  upload: (file: File) => {
    const form = new FormData();
    form.append("file", file);
    return request<{ id: string; resume: Resume; pages: number; words: number }>("/backend/resumes/upload", {
      method: "POST",
      headers: { ...authHeaders() },
      body: form,
    });
  },
  diagnosePdf: (file: File) => {
    const form = new FormData();
    form.append("file", file);
    return request<{ readable: boolean; pages: number; total_words: number; image_pages: number; kind: string; message: string }>("/backend/resumes/diagnose", {
      method: "POST",
      headers: { ...authHeaders() },
      body: form,
    });
  },
  parseText: (text: string) => {
    const form = new FormData();
    form.append("text", text);
    return request<{ id: string; resume: Resume }>("/backend/resumes/parse-text", {
      method: "POST",
      headers: { ...authHeaders() },
      body: form,
    });
  },
  score: (resume: Resume, job_description: string) =>
    request<ATSScore>("/backend/ats/score", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...authHeaders() },
      body: JSON.stringify({ resume, job_description }),
    }),
  improve: (resume: Resume, job_description: string, company?: string) =>
    request<ImprovementPlan>("/backend/improve", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...authHeaders() },
      body: JSON.stringify({ resume, job_description, company: company ?? null }),
    }),
  formats: () =>
    request<{ formats: FormatInfo[]; careers: Record<string, string> }>("/backend/formats", { method: "GET", headers: { ...authHeaders() } }),
  formatRecipe: (format_id: string) =>
    request<{ id: string; name: string; recipe: FormatRecipe; career: string; mine: boolean; public: boolean }>(`/backend/formats/${format_id}/recipe`, {
      method: "GET",
      headers: { ...authHeaders() },
    }),
  themes: () =>
    request<{ themes: ThemeInfo[] }>("/backend/themes", { method: "GET", headers: { ...authHeaders() } }),
  recommend: (resume: Resume, job_description: string, company?: string, role?: string) =>
    request<Recommendation>("/backend/recommend", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...authHeaders() },
      body: JSON.stringify({ resume, job_description, company: company ?? null, role: role ?? null }),
    }),
  companies: () =>
    request<{ companies: { key: string; label: string }[] }>("/backend/companies", { method: "GET", headers: { ...authHeaders() } }),
  pageSizes: () =>
    request<{ page_sizes: PageSizeInfo[] }>("/backend/page-sizes", { method: "GET", headers: { ...authHeaders() } }),
  render: (resume: Resume, format_id: string, theme_id: string, target_pages?: number | null, job_description = "", recipe?: FormatRecipe | null, page_size = "A4", hidden_sections: string[] = [], section_order: string[] = []) =>
    request<RenderResponse>(
      "/backend/render",
      json({ resume, format_id, theme_id, target_pages: target_pages ?? null, job_description, recipe: recipe ?? null, page_size, hidden_sections, section_order }),
    ),
  exportDocx: async (resume: Resume, format_id: string, theme_id: string, target_pages?: number | null, job_description = "", recipe?: FormatRecipe | null, page_size = "A4", hidden_sections: string[] = [], section_order: string[] = []) => {
    const blob = (await request<Blob>(
      "/backend/export-docx",
      json({ resume, format_id, theme_id, target_pages: target_pages ?? null, job_description, recipe: recipe ?? null, page_size, hidden_sections, section_order }),
    )) as unknown as Blob;
    return blob;
  },
  rewrite: (resume: Resume, role = "") =>
    request<RewriteResponse>("/backend/rewrite/bullets", json({ resume, role })),
  feedback: (kind: FeedbackKind, key = "", positive = true) =>
    request<{ ok: boolean }>("/backend/ai/feedback", json({ kind, key, positive })),
  fitToPages: (resume: Resume, job_description: string, target_pages: number, page_size = "A4", hidden_sections: string[] = []) =>
    request<FitPlan>("/backend/fit-to-pages", json({ resume, job_description, target_pages, page_size, hidden_sections })),
  aiInsights: () =>
    request<AIInsights>("/backend/ai/insights", {
      method: "GET",
      headers: { ...authHeaders() },
    }),
  jobsMatch: (resume: Resume, posts: Array<Record<string, unknown>> = []) =>
    request<JobsMatchResponse>("/backend/jobs/match", json({ resume, posts })),
  jobsIntel: (job_description: string, company = "", role = "") =>
    request<JDIntel>("/backend/jd/intel", json({ job_description, company, role })),
  career: {
    graph: (resume: Resume) =>
      request<{ graph: CareerGraph; voice: CareerVoice }>("/backend/career/graph", json({ resume })),
    graphGet: () =>
      request<{ graph: CareerGraph; voice: CareerVoice; updated_at: number }>("/backend/career/graph", {
        method: "GET",
        headers: { ...authHeaders() },
      }),
    intake: (resume: Resume) =>
      request<{ questions: IntakeQuestion[] }>("/backend/career/intake", json({ resume })),
    voice: (resume: Resume) =>
      request<{ voice: CareerVoice }>("/backend/career/voice", json({ resume })),
    workTrail: (resume: Resume) =>
      request<{ trails: Array<{ network: string; handle: string; url: string; repos: Array<{ name: string; language: string; stars: number; url: string }>; checklist: string[]; note: string }> }>("/backend/career/work-trail", json({ resume })),
    hiddenStrengths: (resume: Resume) =>
      request<{ strengths: Array<{ signal: string; where: string; where_id: string; framing: string; why: string }> }>("/backend/career/hidden-strengths", json({ resume })),
    gaps: (resume: Resume, job_description = "", company = "", role = "") =>
      request<{ gaps: { addressable: Array<{ gap: string; evidence: string }>; bridge: Array<{ gap: string; project_idea: string }>; never_claim: Array<{ gap: string; why: string }> }; winning_sample: number }>(
        "/backend/career/gaps", json({ resume, job_description, company, role })),
  },
  match: {
    rank: (resume: Resume, job_description = "", role = "", company = "") =>
      request<{ ranked: RankedBullet[]; requirement_count: number }>("/backend/match/rank-bullets", json({ resume, job_description, role, company })),
    pick: (resume: Resume, job_description = "", max_bullets = 12) =>
      request<{ picked: RankedBullet[]; picked_count: number; total: number }>("/backend/match/pick-for-pages", json({ resume, job_description, max_bullets })),
    variants: (resume: Resume) =>
      request<{ variants: Array<{ id: string; original: string; variants: BulletVariant[] }> }>("/backend/match/variants", json({ resume })),
    positioning: (resume: Resume, job_description = "", role = "") =>
      request<{ statement: string; basis: string[]; overlap_skills: string[] }>("/backend/match/positioning", json({ resume, job_description, role })),
    strategy: (resume: Resume, role = "", job_description = "") =>
      request<{ order: string[]; reasons: string[]; weights: Record<string, string> }>("/backend/match/strategy", json({ resume, role, job_description })),
    coherence: (resume: Resume, role = "", job_description = "") =>
      request<{ keep: Array<{ id: string; title: string; company: string; why: string }>; dilute: Array<{ id: string; title: string; company: string; why: string }>; stray_skills: Array<{ skill: string; note: string }>; verdict: string }>(
        "/backend/match/coherence", json({ resume, job_description, role })),
  },
  quality: {
    claims: (resume: Resume) =>
      request<{ checked: number; flags: Array<{ target: string; kind: string; text: string; fix: string }>; verdict: string; skills_seen: number }>("/backend/quality/claims", json({ resume })),
    screening: (resume: Resume, job_description = "") =>
      request<{ rounds: Array<{ round: string; passed: boolean; detail: string }>; passed: boolean; verdict: string }>("/backend/quality/screening", json({ resume, job_description })),
    interviewPrep: (resume: Resume) =>
      request<{ cards: Array<{ id: string; bullet: string; needs_prep: boolean; questions: Array<{ q: string; why: string }> }>; verdict: string }>(
        "/backend/quality/interview-readiness", json({ resume })),
  },
  outcomes: {
    log: (body: { kind: string; company?: string; role?: string; format_id?: string; detail?: string; application_id?: string }) =>
      request<{ ok: boolean; kind: string }>("/backend/outcomes", json(body)),
    summary: () =>
      request<{ by_kind: Record<string, number>; by_format: Record<string, { applications: number; wins: number }>; win_rate_by_format: Record<string, number>; recent: Array<{ kind: string; key: string; detail: string; created_at: number }> }>(
        "/backend/outcomes/summary", { method: "GET", headers: { ...authHeaders() } }),
  },
  coverLetter: (resume: Resume, job_description: string, company = "", role = "") =>
    request<CoverLetterResponse>("/backend/cover-letter", json({ resume, job_description, company, role })),
  interviewPrep: (resume: Resume, job_description: string) =>
    request<InterviewPrepResponse>("/backend/interview-prep", json({ resume, job_description })),
  interview: {
    companies: () =>
      request<{ companies: string[]; roles: string[]; pairs: Array<{ company: string; role: string }>; catalog_roles: string[] }>(
        "/backend/interview/companies", { method: "GET", headers: { ...authHeaders() } }),
    companyQuestions: (body: { company: string; role: string; job_description: string; resume?: Resume | null }) =>
      request<CompanyQuestionsResponse>("/backend/interview/company-questions", json(body)),
    checkAnswer: (body: { question: string; answer: string; job_description: string; company: string; role: string; resume?: Resume | null }) =>
      request<AnswerCheckResponse>("/backend/interview/check-answer", json({
        ...body,
        provider: selectedAIProvider(),
      })),
  },
  tailorCheck: (resume: Resume, job_description: string) =>
    request<TailorCheckResponse>("/backend/tailor-check", json({ resume, job_description })),
  tailorApply: (resume: Resume, job_description: string, company = "", role = "") =>
    request<TailorApplyResponse>("/backend/tailor-apply", json({ resume, job_description, company, role })),
  clarity: (resume: Resume) =>
    request<ClarityResponse>("/backend/clarity", json({ resume })),
  jdDecode: (job_description: string) =>
    request<JdDecodeResponse>("/backend/jd/decode", json({ job_description })),
  submitCustomFormat: (body: { name: string; best_for: string; description: string; recipe: FormatRecipe; public: boolean; career?: string }) =>
    request<{ id: string; public: boolean }>("/backend/formats/custom", json(body)),
  upvoteFormat: (format_id: string) =>
    request<{ ok: boolean; duplicate: boolean }>(`/backend/formats/custom/${format_id}/upvote`, {
      method: "POST",
      headers: { ...authHeaders() },
    }),
  deleteCustomFormat: (format_id: string) =>
    request<{ ok: boolean }>(`/backend/formats/custom/${format_id}`, {
      method: "DELETE",
      headers: { ...authHeaders() },
    }),
  parserView: (resume: Resume) =>
    request<ParserViewResponse>("/backend/ats/parser-view", json({ resume, job_description: "" })),
  assist: (body: { resume: Resume; job_description?: string; task?: string; selection?: string; provider?: string; company?: string; role?: string }) =>
    request<AssistResponse>("/backend/ai/assist", json(body)),
  providers: () =>
    request<{ providers: AIProvider[]; tasks: Record<string, string> }>("/backend/ai/providers", {
      method: "GET",
      headers: { ...authHeaders() },
    }),
  patternsLibrary: () =>
    request<{ patterns: AcceptedPattern[] }>("/backend/patterns/library", { method: "GET", headers: { ...authHeaders() } }),
  patternsMatch: (job_description: string, limit = 3, resume_skills: string[] = []) =>
    request<{ patterns: AcceptedPattern[] }>("/backend/patterns/match", json({ job_description, limit, resume_skills })),
  patternsAnalyze: (resume: Resume, job_description = "", limit = 3) =>
    request<{ patterns: AcceptedPattern[] }>("/backend/patterns/analyze", json({ resume, job_description, limit })),
  share: (resume: Resume, format_id: string, theme_id: string, password = "", options?: { hidden_sections?: string[]; section_order?: string[]; page_size?: string; target_pages?: number | null }) =>
    request<{ token: string; path: string; views: number }>("/backend/share", json({ resume, format_id, theme_id, password, ...(options ?? {}) })),
  sharedGet: (token: string, password = "") =>
    request<{ resume: Resume; format_id: string; theme_id: string; views: number; html: string; protected: boolean }>(`/backend/share/${token}${password ? `?password=${encodeURIComponent(password)}` : ""}`),
  sharedUnlock: (token: string, password: string) =>
    request<{ resume: Resume; format_id: string; theme_id: string; views: number; html: string; protected: boolean }>(`/backend/share/${token}/unlock`, json({ password })),
  deleteShare: (token: string) =>
    request<{ ok: boolean }>(`/backend/share/${token}`, { method: "DELETE", headers: { ...authHeaders() } }),
  exportMarkdown: (resume: Resume, hiddenSections: string[] = [], sectionOrder: string[] = []) =>
    request<{ markdown: string }>("/backend/export-markdown", json({ resume, hidden_sections: hiddenSections, section_order: sectionOrder })),
  aiReview: (resume: Resume, job_description: string, company = "", role = "") => {
    const provider = typeof window === "undefined" ? "auto" : selectedAIProvider();
    return request<AIReview>(
      "/backend/ats/ai-review",
      json({ resume, job_description, company, role, provider }),
    );
  },
  aiWriting: (resume: Resume) => {
    const provider = typeof window === "undefined" ? "auto" : selectedAIProvider();
    return request<AIWritingResponse>(
      "/backend/content/ai-writing",
      json({ resume, provider }),
    );
  },
  community: {
    list: (params: { company?: string; role?: string; q?: string; outcome?: string; limit?: number; offset?: number } = {}) => {
      const search = new URLSearchParams();
      if (params.company) search.set("company", params.company);
      if (params.role) search.set("role", params.role);
      if (params.q) search.set("q", params.q);
      if (params.outcome) search.set("outcome", params.outcome);
      if (params.limit) search.set("limit", String(params.limit));
      if (params.offset) search.set("offset", String(params.offset));
      const suffix = search.toString() ? `?${search.toString()}` : "";
      return request<CommunityPost[]>(`/backend/community${suffix}`, {
        method: "GET",
        headers: { ...authHeaders() },
      });
    },
    get: (id: string) =>
      request<CommunityPost>(`/backend/community/${id}`, { method: "GET", headers: { ...authHeaders() } }),
    publish: (body: {
      company: string; role: string; job_description?: string; outcome?: string;
      story: string; changes: string[]; tips?: string[];
      resume?: Resume | Record<string, unknown>; format_id?: string; theme_id?: string; include_jd?: boolean;
    }) => request<CommunityPost>("/backend/community", json(body)),
    remove: (id: string) =>
      request<{ ok: boolean }>(`/backend/community/${id}`, {
        method: "DELETE",
        headers: { ...authHeaders() },
      }),
    upvote: (id: string) =>
      request<{ ok: boolean; duplicate: boolean }>(`/backend/community/${id}/upvote`, {
        method: "POST",
        headers: { ...authHeaders() },
      }),
  },
  admin: {
    overview: () =>
      request<AdminOverview>("/backend/admin/overview", { method: "GET", headers: { ...authHeaders() } }),
    users: (params: { q?: string; limit?: number; offset?: number } = {}) => {
      const search = new URLSearchParams();
      if (params.q) search.set("q", params.q);
      if (params.limit) search.set("limit", String(params.limit));
      if (params.offset) search.set("offset", String(params.offset));
      const suffix = search.toString() ? `?${search.toString()}` : "";
      return request<{ total: number; users: AdminUser[] }>(`/backend/admin/users${suffix}`, {
        method: "GET",
        headers: { ...authHeaders() },
      });
    },
    setAdmin: (id: string, is_admin: boolean) =>
      request<{ ok: boolean; id: string; is_admin: boolean }>(`/backend/admin/users/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify({ is_admin }),
      }),
    createResetToken: (id: string) =>
      request<{ token: string; expires_at: number }>(`/backend/admin/users/${id}/reset-token`, {
        method: "POST",
        headers: { ...authHeaders() },
      }),
    events: (params: { kind?: string; limit?: number; offset?: number } = {}) => {
      const search = new URLSearchParams();
      if (params.kind) search.set("kind", params.kind);
      if (params.limit) search.set("limit", String(params.limit));
      if (params.offset) search.set("offset", String(params.offset));
      const suffix = search.toString() ? `?${search.toString()}` : "";
      return request<{ total: number; events: AdminEvent[] }>(`/backend/admin/events${suffix}`, {
        method: "GET",
        headers: { ...authHeaders() },
      });
    },
    requests: (params: { user_id?: string; limit?: number; offset?: number } = {}) => {
      const search = new URLSearchParams();
      if (params.user_id) search.set("user_id", params.user_id);
      if (params.limit) search.set("limit", String(params.limit));
      if (params.offset) search.set("offset", String(params.offset));
      const suffix = search.toString() ? `?${search.toString()}` : "";
      return request<{ total: number; requests: AdminRequest[] }>(`/backend/admin/requests${suffix}`, {
        method: "GET",
        headers: { ...authHeaders() },
      });
    },
    providers: () =>
      request<{ providers: AdminProvider[] }>("/backend/admin/providers", {
        method: "GET",
        headers: { ...authHeaders() },
      }),
    updateProvider: (provider: string, body: { api_key?: string | null; model?: string; base_url?: string; enabled?: boolean }) =>
      request<AdminProvider>(`/backend/admin/providers/${provider}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify(body),
      }),
    jobPosts: (activeOnly = false) =>
      request<{ posts: AdminJobPost[] }>(`/backend/admin/job-posts${activeOnly ? "?active_only=true" : ""}`, {
        method: "GET",
        headers: { ...authHeaders() },
      }),
    createJobPost: (body: Partial<AdminJobPost>) =>
      request<AdminJobPost>("/backend/admin/job-posts", json(body)),
    updateJobPost: (id: string, body: Partial<AdminJobPost>) =>
      request<AdminJobPost>(`/backend/admin/job-posts/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify(body),
      }),
    deleteJobPost: (id: string) =>
      request<{ ok: boolean }>(`/backend/admin/job-posts/${id}`, {
        method: "DELETE",
        headers: { ...authHeaders() },
      }),
  },
  auth: {
    signup: (name: string, email: string, password: string) =>
      request<AuthResponse>("/backend/auth/signup", json({ name, email, password })),
    login: (email: string, password: string) =>
      request<AuthResponse>("/backend/auth/login", json({ email, password })),
    me: () =>
      request<User>("/backend/auth/me", { method: "GET", headers: { ...authHeaders() } }),
    logout: () =>
      request<{ ok: boolean }>("/backend/auth/logout", {
        method: "POST",
        headers: { ...authHeaders() },
      }),
    changeEmail: (new_email: string, password: string) =>
      request<{ email: string }>("/backend/auth/email", json({ new_email, password })),
    changePassword: (current_password: string, new_password: string) =>
      request<{ ok: boolean }>("/backend/auth/password", json({ current_password, new_password })),
    resetPassword: (token: string, new_password: string) =>
      request<{ ok: boolean }>("/backend/auth/reset-password", json({ token, new_password })),
    changeName: (name: string) =>
      request<{ name: string }>("/backend/auth/name", json({ name })),
    deleteAccount: (password: string) =>
      request<{ ok: boolean }>("/backend/auth/me", { ...json({ password }), method: "DELETE" }),
  },
  profile: {
    get: () =>
      request<Profile>("/backend/auth/profile", { method: "GET", headers: { ...authHeaders() } }),
    save: (profile: Profile) =>
      request<Profile>("/backend/auth/profile", { ...json(profile), method: "PUT" }),
  },
  library: {
    list: () =>
      request<ServerDoc[]>("/backend/library", { method: "GET", headers: { ...authHeaders() } }),
    get: (id: string) =>
      request<ServerDoc>(`/backend/library/${id}`, { method: "GET", headers: { ...authHeaders() } }),
    create: (doc: { name: string; company: string; role: string; job_description: string; resume: Resume; format_id?: string; theme_id?: string }) =>
      request<ServerDoc>("/backend/library", json(doc)),
    update: (id: string, patch: { name?: string; company?: string; role?: string; job_description?: string; resume?: Resume }) =>
      request<ServerDoc>(`/backend/library/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify(patch),
      }),
    remove: (id: string) =>
      request<{ ok: boolean }>(`/backend/library/${id}`, {
        method: "DELETE",
        headers: { ...authHeaders() },
      }),
    duplicate: (id: string) =>
      request<ServerDoc>(`/backend/library/${id}/duplicate`, {
        method: "POST",
        headers: { ...authHeaders() },
      }),
  },
};

import type { AIInsights, AIProvider, AIReview, AIWritingResponse, ATSScore, AcceptedPattern, AdminEvent, AdminJobPost, AdminOverview, AdminProvider, AdminRequest, AdminUser, AnswerCheckResponse, AssistResponse, AuthResponse, BulletVariant, CareerGraph, CareerVoice, ClarityResponse, CommunityPost, CompanyQuestionsResponse, CoverLetterResponse, FeedbackKind, FitPlan, FormatInfo, FormatRecipe, ImprovementPlan, IntakeQuestion, InterviewPrepResponse, JDIntel, JdDecodeResponse, JobsMatchResponse, PageSizeInfo, ParserViewResponse, Profile, RankedBullet, Recommendation, RenderResponse, Resume, RewriteResponse, ServerDoc, TailorApplyResponse, TailorCheckResponse, ThemeInfo, User } from "./api-types";
import { selectedAIProvider, getToken, setToken } from "./api-storage";

export * from "./api-types";
export * from "./api-models";
export * from "./api-storage";
