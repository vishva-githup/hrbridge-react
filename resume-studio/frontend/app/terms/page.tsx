import Link from "next/link";

import { PageHeader } from "@/components/PageHeader";

export const metadata = {
  title: "Terms of service: HRBridge Studio",
  description: "The rules for using HRBridge Studio: accounts, acceptable use, AI guidance limits, and community content.",
};

/**
 * Public legal page: no sign-in, no API calls, no tracking.
 */
export default function TermsPage() {
  return (
    <div className="mx-auto w-full max-w-[72ch] space-y-6">
      <PageHeader
        eyebrow="Legal"
        title="Terms of service"
        description="Short version: your facts stay yours, the guidance stays guidance, and you are responsible for what you submit."
        accent="pine"
      />
      <section className="card space-y-4 p-6 text-[15px] leading-[1.7] text-[var(--color-ink-soft)] sm:p-8">
        <div>
          <h2 className="font-[family-name:var(--font-display)] text-lg font-bold text-[var(--color-ink)]">1. The service</h2>
          <p className="mt-1">
            HRBridge Studio scores resumes against job posts, explains every point, and suggests fixes and
            formats. Scores are deterministic measurements from a published rubric. Not guarantees of
            interviews, offers, or any hiring outcome.
          </p>
        </div>
        <div>
          <h2 className="font-[family-name:var(--font-display)] text-lg font-bold text-[var(--color-ink)]">2. Your account</h2>
          <p className="mt-1">
            One free account holds your resumes. You are responsible for keeping your password private and
            for everything submitted under your account. Paid plans may be introduced later; nothing here
            commits to prices, limits, or timelines.
          </p>
        </div>
        <div>
          <h2 className="font-[family-name:var(--font-display)] text-lg font-bold text-[var(--color-ink)]">3. AI guidance, not authorship</h2>
          <p className="mt-1">
            The assistant guides. It never rewrites your history. Do not present AI-suggested wording as
            verified fact: check every number, employer, date, and degree before your resume goes anywhere.
            You are responsible for the truth of your own resume.
          </p>
        </div>
        <div>
          <h2 className="font-[family-name:var(--font-display)] text-lg font-bold text-[var(--color-ink)]">4. Acceptable use</h2>
          <p className="mt-1">
            No fake resumes, no one else&apos;s personal data, no scraping or abuse of shared links, no
            attempts to break other accounts. Community posts must be your own experience, anonymized by you
            first. Our server-side stripping is a safety net, not a license.
          </p>
        </div>
        <div>
          <h2 className="font-[family-name:var(--font-display)] text-lg font-bold text-[var(--color-ink)]">5. Community content</h2>
          <p className="mt-1">
            By posting a hiring story you grant a license to display it anonymized inside the product.
            You can delete your posts; deletion removes the public copy.
          </p>
        </div>
        <div>
          <h2 className="font-[family-name:var(--font-display)] text-lg font-bold text-[var(--color-ink)]">6. Suspension and changes</h2>
          <p className="mt-1">
            Accounts that abuse the service or post other people&apos;s data may be suspended. These terms
            may change as the product grows; material changes will be announced in the app before they take effect.
          </p>
        </div>
        <p className="text-xs text-[var(--color-muted)]">Last updated November 2026. Read with the <Link href="/privacy" className="underline underline-offset-2">privacy policy</Link>.</p>
      </section>
      <div className="no-print flex flex-wrap gap-2">
        <Link href="/privacy" className="btn-secondary px-5 py-2.5 text-sm">Privacy policy</Link>
        <Link href="/signup" className="btn-primary px-5 py-2.5 text-sm">Create a free account</Link>
      </div>
    </div>
  );
}
