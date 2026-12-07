/* =====================================================================
   HR BRIDGE LINK  (merge glue)          Belongs to: PART 2 - Resume Studio
   ---------------------------------------------------------------------
   WHAT THIS FILE DOES
   When a candidate clicks "Build my resume" on a job in the HR Bridge
   website, the website opens this Studio at  /apply?code=..&role=..&jd=..&back=..
   This file remembers that job ("apply context") in the browser so every
   Studio page (editor, builder) knows: "this resume is for job X".

   Nothing here talks to the server. It only reads / writes localStorage.
   ===================================================================== */

export interface ApplyContext {
  jobCode: string; // e.g. "HRB1001" or "STS_2"
  jobRole: string; // e.g. "Business Development"
  jd: string; // the job description text (used by the ATS score)
  backUrl: string; // where the "Back to HR Bridge" button goes
}

const KEY = "hrbridge-link.apply_context";

/** Address of the HR Bridge website (change in frontend/.env.local). */
export const SITE_URL = (process.env.NEXT_PUBLIC_HRBRIDGE_SITE_URL ?? "http://localhost:5173").replace(/\/+$/, "");

/** Only allow links back to the HR Bridge website (never to some other site). */
export function safeBackUrl(url: string | null | undefined): string {
  if (url && url.startsWith(SITE_URL)) return url;
  return `${SITE_URL}/current-openings`;
}

export function readApplyContext(): ApplyContext | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ApplyContext>;
    return {
      jobCode: String(parsed.jobCode ?? ""),
      jobRole: String(parsed.jobRole ?? ""),
      jd: String(parsed.jd ?? ""),
      backUrl: safeBackUrl(parsed.backUrl),
    };
  } catch {
    return null;
  }
}

export function saveApplyContext(ctx: ApplyContext): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(ctx));
  } catch {
    /* private mode: the apply flow still works for this page view */
  }
}

export function clearApplyContext(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}

/** Build a context from the /apply?code=..&role=..&jd=..&back=.. address. Null when no job was sent. */
export function contextFromParams(params: URLSearchParams): ApplyContext | null {
  const role = (params.get("role") ?? "").trim().slice(0, 150);
  const code = (params.get("code") ?? "").trim().slice(0, 40);
  if (!role && !code) return null;
  return {
    jobCode: code,
    jobRole: role,
    jd: (params.get("jd") ?? "").slice(0, 6000),
    backUrl: safeBackUrl(params.get("back")),
  };
}
