"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { api, blankProfile, blankResumeFromProfile, loadLocal, saveLocal, type EducationItem, type ExperienceItem, type Profile, type ProjectItem, type Resume } from "@/lib/api";
import { hasResumeContent } from "@/lib/sample";
import { AuthGateFallback, useRequireAuth } from "@/components/RequireAuth";
import { Icon } from "@/components/Icon";
import { PageHeader } from "@/components/PageHeader";

const emptyJob = (): ExperienceItem => ({ title: "", company: "", dates: "", bullets: [] });
const emptyEdu = (): EducationItem => ({ degree: "", school: "", dates: "" });
const emptyProject = (): ProjectItem => ({ name: "", detail: "" });

/** Resume → profile: contact, summary, skills, certs and every block. */
function profileFromResume(resume: Resume): Profile {
  return {
    phone: resume.phone?.trim() ?? "",
    location: resume.location?.trim() ?? "",
    website: (resume.website ?? "").trim().replace(/\/$/, ""),
    linkedin: (resume.linkedin ?? "").trim().replace(/\/$/, ""),
    summary: resume.summary?.trim() ?? "",
    skills: [...(resume.skills ?? [])],
    experience: (resume.experience ?? []).map((e) => ({
      title: e.title ?? "",
      company: e.company ?? "",
      dates: e.dates ?? "",
      bullets: [...(e.bullets ?? [])],
    })),
    education: (resume.education ?? []).map((e) => ({
      degree: e.degree ?? "",
      school: e.school ?? "",
      dates: e.dates ?? "",
    })),
    projects: (resume.projects ?? []).map((p) => ({ name: p.name ?? "", detail: p.detail ?? "" })),
    certifications: [...(resume.certifications ?? [])],
  };
}

function isBlankProfile(p: Profile): boolean {
  return !p.phone.trim() && !p.location.trim() && !p.website.trim() && !p.linkedin.trim()
    && !p.summary.trim() && p.skills.length === 0 && p.experience.length === 0
    && p.education.length === 0 && p.projects.length === 0 && p.certifications.length === 0;
}

/** True when the resume would add at least one field the profile lacks. */
function fillWouldAdd(current: Profile, built: Profile): boolean {
  if (!current.phone.trim() && built.phone) return true;
  if (!current.location.trim() && built.location) return true;
  if (!current.website.trim() && built.website) return true;
  if (!current.linkedin.trim() && built.linkedin) return true;
  if (!current.summary.trim() && built.summary) return true;
  if (current.skills.length === 0 && built.skills.length > 0) return true;
  if (current.experience.length === 0 && built.experience.length > 0) return true;
  if (current.education.length === 0 && built.education.length > 0) return true;
  if (current.projects.length === 0 && built.projects.length > 0) return true;
  if (current.certifications.length === 0 && built.certifications.length > 0) return true;
  return false;
}

/**
 * Your reusable career profile: contact, summary, skills, and career
 * blocks entered once, prefilled into every new resume by default.
 * Name and email stay account-managed (header shows them).
 */
export default function ProfilePage() {
  const authed = useRequireAuth();
  const router = useRouter();
  const [profile, setProfile] = useState<Profile>(blankProfile());
  const [loaded, setLoaded] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [loadTick, setLoadTick] = useState(0);
  const [busy, setBusy] = useState(false);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [account, setAccount] = useState<{ name: string; email: string } | null>(null);
  const [fillNote, setFillNote] = useState<string | null>(null);
  const [canFill, setCanFill] = useState(false);

  useEffect(() => {
    if (!authed) return;
    let active = true;
    api.auth.me()
      .then((u) => active && setAccount({ name: u.name, email: u.email }))
      .catch(() => undefined);
    api.profile.get()
      .then((p) => {
        if (!active) return;
        const fresh = { ...blankProfile(), ...p };
        setProfile(fresh);
        setLoaded(true);
        setLoadFailed(false);
        // Auto-fill from the parsed resume: a blank profile fills itself
        // (and saves once — there is nothing to lose); a filled one gets
        // a one-click overwrite only when the resume would add something.
        const resume = loadLocal()?.resume ?? null;
        if (!hasResumeContent(resume)) return;
        const built = profileFromResume(resume);
        if (isBlankProfile(fresh)) {
          setProfile(built);
          void api.profile.save(built)
            .then((out) => active && setProfile({ ...blankProfile(), ...out }))
            .catch(() => active && setFillNote("Filled from your current resume on this page, but saving it to your profile failed. Press Save profile to save it."));
          setFillNote("Filled from your current resume. Review and Save any tweak.");
        } else if (fillWouldAdd(fresh, built)) {
          setCanFill(true);
        }
      })
      .catch((err: unknown) => {
        if (!active) return;
        // Keep the blank form locked: enabling Save here would let one edit
        // overwrite the real server profile with mostly-empty fields.
        setError(err instanceof Error ? err.message : "Could not load profile");
        setLoadFailed(true);
      });
    return () => {
      active = false;
    };
  }, [authed, loadTick]);

  if (!authed) return <AuthGateFallback />;

  const set = (patch: Partial<Profile>) => {
    setProfile((p) => ({ ...p, ...patch }));
    setSavedAt(null);
  };

  const cleanProfile = (): Profile => ({
        ...profile,
        phone: profile.phone.trim(),
        location: profile.location.trim(),
        website: profile.website.trim().replace(/\/$/, ""),
        linkedin: profile.linkedin.trim().replace(/\/$/, ""),
        summary: profile.summary.trim(),
        skills: profile.skills.map((s) => s.trim()).filter(Boolean).slice(0, 100),
        certifications: profile.certifications.map((s) => s.trim()).filter(Boolean).slice(0, 50),
        experience: profile.experience
          .filter((e) => e.title.trim() || e.company.trim() || e.bullets.some((b) => b.trim()))
          .slice(0, 50)
          .map((e) => ({ ...e, title: e.title.trim(), company: e.company.trim(), dates: e.dates.trim(), bullets: e.bullets.map((b) => b.trim()).filter(Boolean) })),
        education: profile.education
          .filter((e) => e.degree.trim() || e.school.trim())
          .slice(0, 20)
          .map((e) => ({ degree: e.degree.trim(), school: e.school.trim(), dates: e.dates.trim() })),
        projects: profile.projects
          .filter((p) => p.name.trim() || p.detail.trim())
          .slice(0, 20)
          .map((p) => ({ name: p.name.trim(), detail: p.detail.trim() })),
      });

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const out = await api.profile.save(cleanProfile());
      setProfile({ ...blankProfile(), ...out });
      setSavedAt(new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Save failed. Retry, nothing was lost.");
    } finally {
      setBusy(false);
    }
  };

  const lines = (v: string) => v.split("\n");

  const startFromProfile = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      // Save first: starting a resume from unsaved edits silently stranded
      // them on this page when the user later came back.
      const out = await api.profile.save(cleanProfile());
      const saved = { ...blankProfile(), ...out };
      setProfile(saved);
      setSavedAt(new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }));
      const current = loadLocal();
      if (current?.resume && hasResumeContent(current.resume)) {
        if (!window.confirm("Start a new resume from this profile? It replaces the resume currently loaded in your editor (saved copies in Dashboard are untouched). Continue?")) return;
      }
      const res = saveLocal(blankResumeFromProfile(saved), current?.jd ?? "", current?.company ?? "", current?.role ?? "");
      if (!res.ok) {
        setError(res.error ?? "Profile saved, but the new resume could not be prepared on this device.");
        return;
      }
      router.push("/editor");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save the profile first. Nothing was changed; press Save profile, then try again.");
    } finally {
      setBusy(false);
    }
  };

  const fillFromResume = async () => {    const resume = loadLocal()?.resume ?? null;
    if (!hasResumeContent(resume)) {
      setFillNote("No parsed resume in this browser to fill from. Upload one on the dashboard first.");
      return;
    }
    const built = profileFromResume(resume);
    setProfile(built);
    setCanFill(false);
    setBusy(true);
    try {
      const out = await api.profile.save(built);
      setProfile({ ...blankProfile(), ...out });
      setSavedAt(new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }));
      setFillNote("Replaced with your current resume. Edits save normally from here.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Save failed. Retry, nothing was lost.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <PageHeader
        eyebrow="Once, reused everywhere"
        title="Your career profile"
        description="Enter it once. Every blank resume and every intake starts prefilled from here. Name and email come from your account."
        accent="pine"
      />

      {error ? (
        <div role="alert" className="rounded-2xl border-2 border-[var(--color-ember)] bg-white px-4 py-3 text-sm text-[var(--color-ember-deep)]">{error}</div>
      ) : null}
      {fillNote ? (
        <p role="status" className="rounded-xl bg-[var(--color-paper)] px-4 py-3 text-sm">{fillNote}</p>
      ) : null}
      {canFill ? (
        <section className="card flex flex-wrap items-center gap-3 p-4" aria-label="Fill from resume">
          <p className="min-w-0 flex-1 text-sm text-[var(--color-muted)]">
            <strong className="text-[var(--color-ink)]">Your resume knows more than this profile.</strong>{" "}
            One click replaces every field below with the current resume.
          </p>
          <button onClick={() => void fillFromResume()} disabled={busy} className="btn-primary shrink-0 px-4 py-2 text-sm disabled:opacity-50">
            Fill from current resume
          </button>
        </section>
      ) : null}

      {loadFailed ? (
        <div className="card space-y-3 p-6" role="alert">
          <p className="font-semibold">Your saved profile could not be loaded.</p>
          <p className="text-sm text-[var(--color-muted)]">The form stays locked so a blank page can never overwrite your real profile. Try loading again.</p>
          <button type="button" onClick={() => { setError(null); setLoadFailed(false); setLoadTick((t) => t + 1); }} className="btn-primary min-h-[44px] px-4 py-2.5 text-sm">Try again</button>
        </div>
      ) : !loaded ? (
        <div className="space-y-4" aria-busy="true" aria-label="Loading profile">
          <div className="card glass h-32 animate-pulse" />
          <div className="card glass h-64 animate-pulse" />
        </div>
      ) : (
        <>
          <div className="grid items-start gap-4 lg:grid-cols-2">
          <section className="card glass space-y-4 p-5 sm:p-6" aria-label="Contact and links">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="font-[family-name:var(--font-display)] text-lg font-bold">Contact & links</h2>
            </div>
            <span aria-hidden="true" className="block h-[3px] w-10 rounded-full" style={{ background: "var(--color-pine)" }} />
            <p className="rounded-xl bg-[var(--color-paper)] p-3 text-sm text-[var(--color-ink-soft)]">
              <strong className="text-[var(--color-ink)]">{account?.name || "Your name"}</strong>
              {account?.email ? <> · {account.email}</> : null}
              <span className="mt-1 block text-xs">Name and email live on your account, so every resume greets you correctly. <Link href="/settings" className="font-semibold underline underline-offset-2">Change them in Settings</Link>.</span>
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="profile-phone" className="text-xs font-semibold text-[var(--color-muted)]">Phone</label>
                <input id="profile-phone" value={profile.phone} onChange={(e) => set({ phone: e.target.value })} placeholder="+91 90000 00001" autoComplete="tel" className="field-input mt-1" />
              </div>
              <div>
                <label htmlFor="profile-location" className="text-xs font-semibold text-[var(--color-muted)]">Location</label>
                <input id="profile-location" value={profile.location} onChange={(e) => set({ location: e.target.value })} placeholder="Pune, Maharashtra" autoComplete="address-level2" className="field-input mt-1" />
              </div>
              <div>
                <label htmlFor="profile-website" className="text-xs font-semibold text-[var(--color-muted)]">Website / portfolio</label>
                <input id="profile-website" value={profile.website} onChange={(e) => set({ website: e.target.value })} placeholder="https://you.design" autoComplete="url" className="field-input mt-1" />
              </div>
              <div>
                <label htmlFor="profile-linkedin" className="text-xs font-semibold text-[var(--color-muted)]">LinkedIn</label>
                <input id="profile-linkedin" value={profile.linkedin} onChange={(e) => set({ linkedin: e.target.value })} placeholder="https://linkedin.com/in/you" autoComplete="url" className="field-input mt-1" />
              </div>
            </div>
          </section>

          <section className="card glass space-y-4 p-5 sm:p-6" aria-label="Professional summary">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="font-[family-name:var(--font-display)] text-lg font-bold">Summary</h2>
              <span className="text-xs font-semibold text-[var(--color-muted)]">{profile.summary.trim() ? `${profile.summary.trim().split(/\s+/).length} words` : "empty"}</span>
            </div>
            <span aria-hidden="true" className="block h-[3px] w-10 rounded-full" style={{ background: "var(--color-pine)" }} />
            <div>
              <label htmlFor="profile-summary" className="text-xs font-semibold text-[var(--color-muted)]">Two lines, facts only</label>
              <textarea id="profile-summary" value={profile.summary} onChange={(e) => set({ summary: e.target.value })} rows={4} placeholder="Product analyst with 4 years in fintech. Known for measurable reporting wins." className="field-input mt-1" />
            </div>
          </section>

          <section className="card glass space-y-4 p-5 sm:p-6" aria-label="Skills">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="font-[family-name:var(--font-display)] text-lg font-bold">Skills {profile.skills.length > 0 ? <span className="text-sm font-semibold text-[var(--color-muted)]">· {profile.skills.length}</span> : null}</h2>
            </div>
            <span aria-hidden="true" className="block h-[3px] w-10 rounded-full" style={{ background: "var(--color-pine)" }} />
            <div>
              <label htmlFor="profile-skills" className="text-xs font-semibold text-[var(--color-muted)]">Skills <span className="font-normal">(one per line)</span></label>
              <textarea id="profile-skills" value={profile.skills.join("\n")} onChange={(e) => set({ skills: lines(e.target.value) })} rows={5} placeholder={"SQL\nPython\ndbt"} className="field-input mt-1" />
            </div>
          </section>

          <section className="card glass space-y-4 p-5 sm:p-6" aria-label="Certifications">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="font-[family-name:var(--font-display)] text-lg font-bold">Certifications {profile.certifications.length > 0 ? <span className="text-sm font-semibold text-[var(--color-muted)]">· {profile.certifications.length}</span> : null}</h2>
            </div>
            <span aria-hidden="true" className="block h-[3px] w-10 rounded-full" style={{ background: "var(--color-pine)" }} />
            <div>
              <label htmlFor="profile-certs" className="text-xs font-semibold text-[var(--color-muted)]">Certifications <span className="font-normal">(one per line)</span></label>
              <textarea id="profile-certs" value={profile.certifications.join("\n")} onChange={(e) => set({ certifications: lines(e.target.value) })} rows={5} placeholder={"dbt Fundamentals\nAWS Cloud Practitioner"} className="field-input mt-1" />
            </div>
          </section>

          <section className="card glass space-y-4 p-5 sm:p-6 lg:col-span-2" aria-label="Reusable experience">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-[family-name:var(--font-display)] text-lg font-bold">Experience {profile.experience.length > 0 ? <span className="text-sm font-semibold text-[var(--color-muted)]">· {profile.experience.length} role{profile.experience.length === 1 ? "" : "s"}</span> : null}</h2>
              <button onClick={() => set({ experience: [...profile.experience, emptyJob()] })} className="btn-secondary px-3 py-1.5 text-xs">+ Add role</button>
            </div>
            <span aria-hidden="true" className="block h-[3px] w-10 rounded-full" style={{ background: "var(--color-pine)" }} />
            {profile.experience.length === 0 ? (
              <p className="text-sm text-[var(--color-muted)]">No saved roles yet. Add the ones you reuse across applications.</p>
            ) : null}
            {profile.experience.map((job, i) => (
              <div key={i} className="rounded-2xl border border-[var(--color-line)] bg-white/70 p-4">
                <div className="grid gap-3 sm:grid-cols-3">
                  <div>
                    <label className="text-xs font-semibold text-[var(--color-muted)]" htmlFor={`exp-title-${i}`}>Title</label>
                    <input id={`exp-title-${i}`} value={job.title} onChange={(e) => set({ experience: profile.experience.map((j, k) => (k === i ? { ...j, title: e.target.value } : j)) })} placeholder="Product Analyst" className="field-input mt-1" />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-[var(--color-muted)]" htmlFor={`exp-company-${i}`}>Company</label>
                    <input id={`exp-company-${i}`} value={job.company} onChange={(e) => set({ experience: profile.experience.map((j, k) => (k === i ? { ...j, company: e.target.value } : j)) })} placeholder="PayQ" className="field-input mt-1" />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-[var(--color-muted)]" htmlFor={`exp-dates-${i}`}>Dates</label>
                    <input id={`exp-dates-${i}`} value={job.dates} onChange={(e) => set({ experience: profile.experience.map((j, k) => (k === i ? { ...j, dates: e.target.value } : j)) })} placeholder="2021 to present" className="field-input mt-1" />
                  </div>
                </div>
                <div className="mt-3">
                  <label className="text-xs font-semibold text-[var(--color-muted)]" htmlFor={`exp-bullets-${i}`}>Bullets <span className="font-normal">(one per line)</span></label>
                  <textarea id={`exp-bullets-${i}`} value={job.bullets.join("\n")} onChange={(e) => set({ experience: profile.experience.map((j, k) => (k === i ? { ...j, bullets: lines(e.target.value) } : j)) })} rows={3} placeholder="Led migration of reporting to dbt, cutting refresh time 60%" className="field-input mt-1" />
                </div>
                <button onClick={() => set({ experience: profile.experience.filter((_, k) => k !== i) })} className="mt-2 inline-flex min-h-[44px] items-center text-xs font-semibold text-[var(--color-ember-deep)] underline underline-offset-2">Remove role</button>
              </div>
            ))}
          </section>

          <section className="card glass space-y-4 p-5 sm:p-6" aria-label="Reusable education">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-[family-name:var(--font-display)] text-lg font-bold">Education {profile.education.length > 0 ? <span className="text-sm font-semibold text-[var(--color-muted)]">· {profile.education.length}</span> : null}</h2>
              <button onClick={() => set({ education: [...profile.education, emptyEdu()] })} className="btn-secondary px-3 py-1.5 text-xs">+ Add education</button>
            </div>
            <span aria-hidden="true" className="block h-[3px] w-10 rounded-full" style={{ background: "var(--color-pine)" }} />
            {profile.education.length === 0 ? (
              <p className="text-sm text-[var(--color-muted)]">No saved education yet.</p>
            ) : null}
            {profile.education.map((edu, i) => (
              <div key={i} className="grid gap-3 rounded-2xl border border-[var(--color-line)] bg-white/70 p-4 sm:grid-cols-3">
                <div>
                  <label className="text-xs font-semibold text-[var(--color-muted)]" htmlFor={`edu-degree-${i}`}>Degree</label>
                  <input id={`edu-degree-${i}`} value={edu.degree} onChange={(e) => set({ education: profile.education.map((d, k) => (k === i ? { ...d, degree: e.target.value } : d)) })} placeholder="B.Com" className="field-input mt-1" />
                </div>
                <div>
                  <label className="text-xs font-semibold text-[var(--color-muted)]" htmlFor={`edu-school-${i}`}>School</label>
                  <input id={`edu-school-${i}`} value={edu.school} onChange={(e) => set({ education: profile.education.map((d, k) => (k === i ? { ...d, school: e.target.value } : d)) })} placeholder="Pune University" className="field-input mt-1" />
                </div>
                <div className="flex items-end gap-2">
                  <div className="flex-1">
                    <label className="text-xs font-semibold text-[var(--color-muted)]" htmlFor={`edu-dates-${i}`}>Dates</label>
                    <input id={`edu-dates-${i}`} value={edu.dates} onChange={(e) => set({ education: profile.education.map((d, k) => (k === i ? { ...d, dates: e.target.value } : d)) })} placeholder="2019" className="field-input mt-1" />
                  </div>
                  <button onClick={() => set({ education: profile.education.filter((_, k) => k !== i) })} className="inline-flex min-h-[44px] shrink-0 items-center px-2 py-2 text-xs font-semibold text-[var(--color-ember-deep)] underline underline-offset-2">Remove</button>
                </div>
              </div>
            ))}
          </section>

          <section className="card glass space-y-4 p-5 sm:p-6" aria-label="Reusable projects">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-[family-name:var(--font-display)] text-lg font-bold">Projects {profile.projects.length > 0 ? <span className="text-sm font-semibold text-[var(--color-muted)]">· {profile.projects.length}</span> : null}</h2>
              <button onClick={() => set({ projects: [...profile.projects, emptyProject()] })} className="btn-secondary px-3 py-1.5 text-xs">+ Add project</button>
            </div>
            <span aria-hidden="true" className="block h-[3px] w-10 rounded-full" style={{ background: "var(--color-pine)" }} />
            {profile.projects.length === 0 ? (
              <p className="text-sm text-[var(--color-muted)]">No saved projects yet. Side work counts as proof.</p>
            ) : null}
            {profile.projects.map((project, i) => (
              <div key={i} className="rounded-2xl border border-[var(--color-line)] bg-white/70 p-4">
                <div>
                  <label className="text-xs font-semibold text-[var(--color-muted)]" htmlFor={`proj-name-${i}`}>Project name</label>
                  <input id={`proj-name-${i}`} value={project.name} onChange={(e) => set({ projects: profile.projects.map((p, k) => (k === i ? { ...p, name: e.target.value } : p)) })} placeholder="Funnel drop-off dashboard" className="field-input mt-1" />
                </div>
                <div className="mt-3">
                  <label className="text-xs font-semibold text-[var(--color-muted)]" htmlFor={`proj-detail-${i}`}>What it proved</label>
                  <textarea id={`proj-detail-${i}`} value={project.detail} onChange={(e) => set({ projects: profile.projects.map((p, k) => (k === i ? { ...p, detail: e.target.value } : p)) })} rows={2} placeholder="Event-level Tableau dashboard that lifted activation 11%." className="field-input mt-1" />
                </div>
                <button onClick={() => set({ projects: profile.projects.filter((_, k) => k !== i) })} className="mt-2 inline-flex min-h-[44px] items-center text-xs font-semibold text-[var(--color-ember-deep)] underline underline-offset-2">Remove project</button>
              </div>
            ))}
          </section>
          </div>

          <div className="safe-bottom no-print sticky bottom-4 flex justify-center">
            <div className="flex items-center gap-3 rounded-full py-2 pr-2 pl-6 backdrop-blur-2xl" style={{ background: "rgb(255 255 255 / 0.85)", boxShadow: "inset 0 0 0 1px rgb(30 41 59 / 0.08), 0 32px 64px -24px rgb(30 41 59 / 0.45)" }}>
              <p className="text-xs text-[var(--color-muted)]" role="status">
                {savedAt ? `Saved ${savedAt}` : "Edits stay on this page until you save."}
              </p>
              <button onClick={save} disabled={busy} className="btn-primary px-6 py-2.5 text-sm disabled:opacity-50">
                {busy ? "Saving…" : "Save profile"}
              </button>
            </div>
          </div>
          <div className="flex flex-col items-center gap-2 pt-2 text-center">
            <button onClick={() => void startFromProfile()} disabled={busy} className="btn-primary px-6 py-2.5 text-sm disabled:opacity-50">{busy ? "Saving profile first…" : <>New resume from this profile <Icon name="arrow_forward" /></>}</button>
            <p className="text-sm text-[var(--color-muted)]">
              Prefills a blank resume with everything above.{" "}
              <Link href="/editor" className="font-semibold underline underline-offset-2">Open the editor</Link>
              {" · "}
              <Link href="/career" className="font-semibold underline underline-offset-2">See it as a career graph <Icon name="arrow_forward" /></Link>
            </p>
          </div>
        </>
      )}
    </div>
  );
}
