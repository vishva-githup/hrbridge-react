/* Shared API shapes: zero runtime, zero imports — safe anywhere. */

export type FeedbackKind =
  | "fix_applied"
  | "fix_dismissed"
  | "rewrite_accepted"
  | "rewrite_rejected"
  | "rewrite_style"
  | "keyword_added"
  | "format_chosen"
  | "theme_chosen";

export interface ExperienceItem {
  title: string;
  company: string;
  dates: string;
  bullets: string[];
  list_style?: "bullets" | "numbers";
}

export interface EducationItem {
  degree: string;
  school: string;
  dates: string;
}

export interface ProjectItem {
  name: string;
  detail: string;
}

export interface PublicationItem {
  title: string;
  venue: string;
  year: string;
  url: string;
}

export interface ProfileLink {
  network: string;
  handle: string;
  url: string;
}

export interface KnownNetwork {
  id: string;
  label: string;
  domain: string;
  placeholder: string;
}

export interface Resume {
  name: string;
  email: string;
  phone: string;
  location: string;
  linkedin: string;
  website: string;
  summary: string;
  skills: string[];
  experience: ExperienceItem[];
  education: EducationItem[];
  projects: ProjectItem[];
  publications: PublicationItem[];
  certifications: string[];
  courses: string[];
  awards: string[];
  languages: string[];
  google_scholar: string;
  orcid: string;
  photo: string;
  profiles: ProfileLink[];
  raw_text: string;
  sections_found: string[];
}

export interface Profile {
  phone: string;
  location: string;
  website: string;
  linkedin: string;
  summary: string;
  skills: string[];
  experience: ExperienceItem[];
  education: EducationItem[];
  projects: ProjectItem[];
  certifications: string[];
}

export type Milestone = "scored" | "edited" | "designed";

export interface FlowProgress {
  upload: boolean;
  score: boolean;
  edit: boolean;
  design: boolean;
}

/** Stage checks, each verifiable right now: content exists, a score exists
 * for this exact content, this content was edited, this content was
 * exported. No hidden timestamps, no other-device ghosts. */
export interface DimensionScore {
  key: string;
  label: string;
  score: number;
  weight: number;
  detail: string;
  why: string;
  fix: string;
}

export interface ATSScore {
  score: number;
  verdict: "strong" | "fair" | "needs_work";
  dimensions: DimensionScore[];
  matched_keywords: string[];
  missing_keywords: string[];
  matched_skills: string[];
  missing_skills: string[];
}

export interface Suggestion {
  area: string;
  priority: "high" | "medium" | "low";
  what: string;
  why: string;
  fix: string;
}

export interface ImprovementPlan {
  suggestions: Suggestion[];
  quick_wins: string[];
}

export interface FormatInfo {
  id: string;
  name: string;
  best_for: string;
  description: string;
  layout: string;
  ats_safe: boolean;
  community: boolean;
  votes: number;
  suggested_theme?: string;
}

export type LayoutFamily = "classic" | "banner" | "grid" | "academic" | "sidebar" | "columns";
export type SkillsStyle = "chips" | "grid" | "inline";

export interface FormatRecipe {
  layout: LayoutFamily;
  order: string[];
  skills_style: SkillsStyle;
  summary_title: string;
  compact: boolean;
  ats_safe?: boolean;
}

export interface TailorChange {
  type: string;
  where: string;
  before: string;
  after: string;
  why: string;
  job_index?: number;
  bullet_index?: number;
}

export interface TailorApplyResponse {
  resume: Resume;
  changes: TailorChange[];
  recommendation: Recommendation;
}

export interface ClarityFlag {
  code: string;
  span?: string;
  message: string;
}

export interface ClarityIssue {
  job: string;
  bullet: string;
  flags: ClarityFlag[];
}

export interface ClarityResponse {
  issues: ClarityIssue[];
  meta: Array<{ code: string; message: string }>;
  checked: number;
}

export interface JdDecodeResponse {
  must_haves: string[];
  nice_to_haves: string[];
  context: string[];
  logistics: { years: string[]; degree: string; work_mode: string; salary_hint: string };
  red_flags: string[];
}

export interface ThemeInfo {
  id: string;
  name: string;
  primary: string;
  accent: string;
  font_heading: string;
  font_body: string;
  best_for: string;
}

export interface Recommendation {
  format_id: string;
  theme_id: string;
  reasons: string[];
}

export interface PageSizeInfo {
  id: string;
  label: string;
  width_mm: number;
  height_mm: number;
  area_factor: number;
}

export interface RenderResponse {
  html: string;
  format: FormatInfo;
  theme: ThemeInfo;
  fitted: boolean;
  plan: FitPlanSummary | null;
  page_size: string;
  hidden_sections: string[];
}

export interface FitPlanSummary {
  target_pages: number;
  kept?: unknown;
  dropped?: unknown;
  reasons?: string[];
  [key: string]: unknown;
}

export interface FitPlan extends FitPlanSummary {
  resume: Resume;
}

export interface RewriteVariant {
  style: string;
  text: string;
}

export interface RewriteBullet {
  job: string;
  original: string;
  variants: RewriteVariant[];
}

export interface RewriteResponse {
  bullets: RewriteBullet[];
  summary: string;
}

export interface LearnedPattern {
  key: string;
  accepted: number;
  rejected: number;
}

export interface AIInsights {
  total_signals: number;
  my_signals: number;
  top_learned: LearnedPattern[];
  [key: string]: unknown;
}

export interface JobsMatchResponse {
  roles: Array<Record<string, unknown>>;
  posts: Array<Record<string, unknown>>;
}

export interface CoverLetterResponse {
  subject: string;
  greeting: string;
  body: string;
  sender: string;
  matched: string[];
  gaps: string[];
  tips: string[];
}

export interface StarStory {
  title: string;
  situation: string;
  task: string;
  action: string;
  result: string;
  source_bullet: string;
}

export interface InterviewQuestion {
  question: string;
  why: string;
  angle: string;
}

export interface InterviewPrepResponse {
  elevator: string;
  star_stories: StarStory[];
  questions: InterviewQuestion[];
}

/** A question read from a public page (with its source) or a role pattern. */
export interface CompanyQuestion {
  id: string;
  question: string;
  origin: "web" | "pattern";
  why: string;
  angle: string;
  source_title: string;
  source_url: string;
  source_site: string;
}

export interface CompanyQuestionsResponse {
  company: string;
  role: string;
  questions: CompanyQuestion[];
  web_count: number;
  pattern_count: number;
  sources: Array<{ title: string; url: string; site: string; questions: number }>;
  searched: boolean;
  cached: boolean;
  note: string;
}

export interface AnswerCheck {
  status: "pass" | "warn" | "fail";
  label: string;
  detail: string;
}

export interface AnswerCheckResponse {
  score: number;
  verdict: string;
  checks: AnswerCheck[];
  strengths: string[];
  gaps: string[];
  next_steps: string[];
  own_facts: string[];
  outline: string[];
  /** "ai" when a model judged the answer, "rules" when the built-in rubric did. */
  checker?: "ai" | "rules";
  provider?: string;
  model?: string;
  note?: string;
}

/** One AI-writing fingerprint: a verbatim line, its signal, and a humanizing hint. */
export interface AIWritingFlag {
  quote: string;
  section: string;
  signal: "no_proof" | "cliche" | "generic_opener" | "hedge" | "bloated" | "uniform_shape" | "model_tell";
  models?: string[];
  hint: string;
}

export interface AIWritingResponse {
  band: "too_short" | "reads_human" | "mixed" | "reads_ai_assisted";
  verdict: string;
  flags: AIWritingFlag[];
  counts: { checked: number; flagged: number };
  families?: Record<string, number>;
  /** "ai" when a model judged the resume, "rules" when the built-in rubric did. */
  checker?: "ai" | "rules";
  provider?: string;
  model?: string;
  note?: string;
}

export interface TailorRequirement {
  text: string;
  status: "matched" | "partial" | "missing";
  evidence: string;
  hits: string[];
}

export interface TailorCheckResponse {
  requirements: TailorRequirement[];
  counts: { matched: number; partial: number; missing: number };
  coverage: number;
}

export interface ParserViewResponse {
  text: string;
  words: number;
  sections: string[];
  one_page: boolean;
}

export interface AIProvider {
  id: string;
  label: string;
  default_model: string;
  default_base_url: string;
  key_hint?: string;
}

export interface CommunityEvidence {
  id: string;
  company: string;
  role: string;
  outcome: string;
  outcome_label: string;
  changes: string[];
  tips: string[];
  votes: number;
}

export interface JDRequirement {
  id: string;
  text: string;
  kind: "must" | "nice" | "implied" | "boilerplate";
  weight: number;
  count: number;
  sources: number[];
}

export interface RankedBullet {
  id: string;
  job: string;
  text: string;
  score: number;
  requirements: string[];
}

export interface BulletVariant {
  angle: string;
  text: string;
}

export interface CareerGraph {
  experiences: Array<{ id: string; title: string; company: string; dates: string; bullets: string[]; skills: string[]; metrics: string[] }>;
  skills: Array<{ name: string; evidence: string[]; count: number }>;
  metrics: string[];
  stories: Array<{ id: string; job_id: string; job: string; text: string }>;
  built_at: number;
}

export interface CareerVoice {
  bullet_count: number;
  avg_words: number;
  metric_density: number;
  top_verbs: Array<{ verb: string; count: number }>;
  active_voice_share: number;
  guidance: string;
}

export interface IntakeQuestion {
  target: string;
  question: string;
  why: string;
  kind: string;
}

export interface JDIntel {
  requirements: JDRequirement[];
  counts: { must: number; nice: number; implied: number; boilerplate: number };
  language_map: Array<{ term: string; count: number }>;
  level: { level: string; confidence: string; evidence: string[]; bar: string; order: string[] };
  risks: Array<{ signal: string; cue: string; where: string; how_to_address: string }>;
  company: { matched: boolean; label: string; format_id: string; theme_id: string; rules: string[]; tips: string[] };
  company_ai: {
    priorities: Array<{ label: string; basis: string }>;
    vocabulary: string[];
    mirror_advice: string[];
    watch_outs: string[];
    powered_by: string;
  } | null;
  team_ai: {
    likely_concerns: string[];
    questions_they_ask: Array<{ question: string; why: string }>;
    vocab_to_mirror: string[];
    research_leads: string[];
    powered_by: string;
  } | null;
  similar: {
    postings: Array<{ id: string; company: string; role: string; outcome: string; changes: string[] }>;
    market_skills: Array<{ term: string; count: number }>;
  };
  winning_profile: {
    sample_size: number;
    outcomes: Record<string, number>;
    typical_skills: Array<{ term: string; count: number }>;
    stories: Array<{ id: string; company: string; role: string; outcome: string; changes: string[]; tips: string[] }>;
  };
  team_brief: { stack_terms: string[]; vocabulary: string[]; checklist: string[] };
}

export interface CommunityPost extends CommunityEvidence {
  author_name: string;
  job_description: string;
  story: string;
  resume: Resume;
  format_id: string;
  theme_id: string;
  created_at: number;
  mine: boolean;
}

export interface AssistResponse {
  mode: "ai" | "rules";
  task: string;
  summary: string;
  fixes: string[];
  bullets: Array<{ original?: string; rewrite?: string; text?: string; job?: string }>;
  note: string;
  provider?: string;
  model?: string;
  community?: CommunityEvidence[];
}

export interface AcceptedPattern {
  id: string;
  role_family: string;
  title: string;
  excerpt: string;
  bullets: string[];
  skills: string[];
  jd_hints: string[];
  match_score?: number;
  why?: string;
  coverage?: { have: string[]; missing: string[] } | null;
  peer?: { stories: number; top_skills: string[]; echo?: number };
}

export interface User {
  id: string;
  name: string;
  email: string;
  is_admin: boolean;
  created_at: number;
}

export interface AdminOverview {
  users: number;
  admins: number;
  signups_7d: number;
  resumes: number;
  community_posts: number;
  custom_formats: number;
  job_posts: number;
  feedback_events: number;
  requests_24h: number;
  providers: Array<{ provider: string; enabled: boolean; configured: boolean }>;
}

export interface AdminUser {
  id: string;
  name: string;
  email: string;
  is_admin: boolean;
  created_at: number;
  resumes: number;
  posts: number;
  last_seen: number | null;
}

export interface AdminEvent {
  id: string;
  user_id: string;
  email: string | null;
  kind: string;
  key: string;
  value: string;
  created_at: number;
}

export interface AdminRequest {
  id: string;
  user_id: string;
  email: string | null;
  method: string;
  path: string;
  status: number;
  ms: number;
  created_at: number;
}

export interface AdminProvider {
  provider: string;
  enabled: boolean;
  configured: boolean;
  key_hint: string;
  model: string;
  base_url: string;
  updated_at: number;
}

export interface AdminJobPost {
  id: string;
  title: string;
  company: string;
  field: string;
  description: string;
  must_skills: string[];
  nice_skills: string[];
  title_words: string[];
  min_years: number;
  active: boolean;
  created_at: number;
}

export interface AuthResponse {
  token: string;
  user: User;
}

/** Optional design choices captured with a document or backup. Older account
 * documents do not have these fields, so consumers fall back without erasing
 * a choice that is present. */
export interface DesignMetadata {
  formatId?: string;
  themeId?: string;
  targetPages?: number | null;
  pageSize?: string;
  hiddenSections?: string[];
}

export interface ServerDoc extends DesignMetadata {
  id: string;
  name: string;
  company: string;
  role: string;
  job_description: string;
  score: number | null;
  verdict: string;
  /** Snake-case design fields as stored by the library API. */
  format_id?: string;
  theme_id?: string;
  resume: Resume;
  created_at: string;
  updated_at: string;
}

export interface AIFinding {
  area: "format" | "content" | "relevance" | "quality";
  severity: "high" | "medium" | "low";
  location: string;
  issue: string;
  change_basis: string;
  why: string;
}

export interface AIReview {
  mode: "ai" | "rules";
  engine_score: number;
  verdict: string;
  findings: AIFinding[];
  community?: CommunityEvidence[];
  note: string;
}

export interface ResumeVersion {
  id: string;
  saved_at: string;
  label: string;
  resume: Resume;
}

export type TrackerStage = "applied" | "screening" | "interview" | "offer" | "rejected";

export interface TrackerItem {
  id: string;
  company: string;
  role: string;
  stage: TrackerStage;
  applied_at: string;
  notes: string;
  coverage: number | null;
  job_description: string;
  formatId?: string;
  outcomeLogged?: string;
}

export type MemoryKind = "title" | "company" | "skill" | "school" | "degree" | "location";

export interface FieldMemory {
  title: string[];
  company: string[];
  skill: string[];
  school: string[];
  degree: string[];
  location: string[];
}

export interface AISettings {
  provider: string;
  model: string;
}

export interface LibraryDoc extends DesignMetadata {
  id: string;
  name: string;
  updated_at: string;
  company: string;
  role: string;
  resume: Resume;
  jd: string;
}

// Ids and timestamps are event-time facts, not render-time facts. They live
// out here on purpose: the React compiler flags impure calls made inside a
// component body, and every caller is a click handler.
