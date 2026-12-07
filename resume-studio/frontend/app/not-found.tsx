import Link from "next/link";

/**
 * Branded dead end: every flow gets a way back, never a bare browser 404.
 */
export default function NotFound() {
  return (
    <div className="mx-auto max-w-xl space-y-5 text-center">
      <p className="eyebrow mx-auto">Lost page</p>
      <h1 className="font-[family-name:var(--font-display)] text-5xl font-bold tracking-[-0.04em]">
        Nothing filed here.
      </h1>
      <p className="mx-auto max-w-md text-sm leading-relaxed text-[var(--color-muted)]">
        This page doesn&apos;t exist or moved. Your resumes are safe. Pick up where you left off.
      </p>
      <div className="flex flex-wrap items-center justify-center gap-3">
        <Link href="/" className="btn-primary px-6 py-2.5 text-sm">
          Back to start
        </Link>
        <Link href="/dashboard" className="btn-secondary px-6 py-2.5 text-sm">
          Check a resume
        </Link>
      </div>
    </div>
  );
}
