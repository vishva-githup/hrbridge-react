import Link from "next/link";

import { PageHeader } from "@/components/PageHeader";

export const metadata = {
  title: "Privacy policy: HRBridge Studio",
  description: "What HRBridge Studio stores, what it never stores, and how to export or delete everything.",
};

/**
 * Public legal page: no sign-in, no API calls, no tracking.
 * Every claim below mirrors the implementation (see docs/security-privacy.md).
 */
export default function PrivacyPage() {
  return (
    <div className="mx-auto w-full max-w-[72ch] space-y-6">
      <PageHeader
        eyebrow="Legal"
        title="Privacy policy"
        description="Plain language first: what we keep, what we never keep, and how you take your data with you."
        accent="pine"
      />
      <section className="card space-y-4 p-6 text-[15px] leading-[1.7] text-[var(--color-ink-soft)] sm:p-8">
        <div>
          <h2 className="font-[family-name:var(--font-display)] text-lg font-bold text-[var(--color-ink)]">Your account</h2>
          <p className="mt-1">
            Name, email, and a salted password hash (PBKDF2, no reversible passwords anywhere).
            Sign-in sessions are random tokens; only a hash of each token is stored, and tokens expire after 30 days.
          </p>
        </div>
        <div>
          <h2 className="font-[family-name:var(--font-display)] text-lg font-bold text-[var(--color-ink)]">Your work</h2>
          <p className="mt-1">
            Resumes, job posts, scores, career graphs, application-tracker outcomes, and custom formats.
            Everything you need to reopen any tailored copy on any device. Export any time (DOCX, Markdown),
            delete any time from inside the app.
          </p>
        </div>
        <div>
          <h2 className="font-[family-name:var(--font-display)] text-lg font-bold text-[var(--color-ink)]">AI processing</h2>
          <p className="mt-1">
            When the workspace enables an AI provider, your resume text and the job post are sent to that
            provider to produce guidance. Never rewritten prose. API keys are held server-side by the
            workspace admin; your browser never sees them. With no provider enabled, everything runs on the
            built-in rules engine and nothing leaves the server.
          </p>
        </div>
        <div>
          <h2 className="font-[family-name:var(--font-display)] text-lg font-bold text-[var(--color-ink)]">Community stories</h2>
          <p className="mt-1">
            Hiring stories are anonymized: names, emails, phones, and links are stripped server-side before
            anything is shown. Never post someone else&apos;s story, and never post contact details.
          </p>
        </div>
        <div>
          <h2 className="font-[family-name:var(--font-display)] text-lg font-bold text-[var(--color-ink)]">What we never do</h2>
          <p className="mt-1">
            No advertising trackers, no analytics beacons, no sale of personal data, no invented metrics about you.
            The browser keeps a working copy of your resume draft and your sign-in token on your own device.
            That is localStorage, not tracking, and clearing it only signs you out on that device.
          </p>
        </div>
        <div>
          <h2 className="font-[family-name:var(--font-display)] text-lg font-bold text-[var(--color-ink)]">Shared links</h2>
          <p className="mt-1">
            A share link shows that one resume to anyone who opens the link (plus a password, if you set one).
            Treat the link like a copy of the document: anyone holding it can read it.
          </p>
        </div>
        <div>
          <h2 className="font-[family-name:var(--font-display)] text-lg font-bold text-[var(--color-ink)]">Questions or deletion</h2>
          <p className="mt-1">
            Ask your workspace admin, or delete your account data from Settings. Account deletion removes
            resumes, profile, career graph, community stories, and sessions from our servers. Copies stored
            only on this device (including tracker history) stay on this device until you remove them here.
          </p>
        </div>
        <p className="text-xs text-[var(--color-muted)]">Last updated November 2026. Material changes will be announced in the app before they take effect.</p>
      </section>
      <div className="no-print flex flex-wrap gap-2">
        <Link href="/terms" className="btn-secondary px-5 py-2.5 text-sm">Terms of service</Link>
        <Link href="/signup" className="btn-primary px-5 py-2.5 text-sm">Create a free account</Link>
      </div>
    </div>
  );
}
