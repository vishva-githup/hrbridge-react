"use client";

import Link from "next/link";

import { FooterNav } from "@/components/FooterNav";

/**
 * Slim footer: brand line, legal links, copyright. Navigation lives in the
 * header and in the pages themselves — the footer is not a sitemap.
 */
export default function FooterBlock() {
  return (
    <section className="footer-4 no-print flex w-full items-center justify-center bg-[var(--color-pine-deep)] px-6 py-10 text-foreground">
      <footer className="mx-auto flex w-full max-w-6xl flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <p className="text-base font-semibold tracking-tight">HRBridge Studio</p>
          <p className="mt-1 max-w-md text-sm leading-relaxed text-muted-foreground">
            Score against any job post, get guidance that never invents your facts, and export an ATS-safe resume.
          </p>
        </div>
        <div className="flex flex-col items-start gap-3 sm:items-end">
          <p className="flex flex-wrap gap-5 text-sm">
            <FooterNav />
            <Link href="/privacy" className="inline-flex min-h-[44px] items-center px-2 text-muted-foreground transition-colors hover:text-foreground">
              Privacy
            </Link>
            <Link href="/terms" className="inline-flex min-h-[44px] items-center px-2 text-muted-foreground transition-colors hover:text-foreground">
              Terms
            </Link>
          </p>
          <p className="text-sm text-muted-foreground">
            © <span suppressHydrationWarning>{new Date().getFullYear()}</span>{" "}
            HRBridge Studio. Your facts stay yours.
          </p>
        </div>
      </footer>
    </section>
  );
}
