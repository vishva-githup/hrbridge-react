"use client";

import Link from "next/link";
import { useState } from "react";

import { loadLocal } from "@/lib/api";
import { Icon } from "@/components/Icon";
import { FixList } from "@/components/FixList";
import { MatchQuality } from "@/components/MatchQuality";
import { AuthGateFallback, useRequireAuth } from "@/components/RequireAuth";
import { PageHeader } from "@/components/PageHeader";

/**
 * The fix list, full page: the same component Score embeds, with room to
 * breathe. One source of truth — never a competing summary.
 */
export default function ImprovePage() {
  const [input] = useState(() => (typeof window === "undefined" ? null : loadLocal()));
  const authed = useRequireAuth();

  if (!authed) return <AuthGateFallback />;

  if (!input?.resume || !input?.jd) {
    return (
      <div className="card space-y-3 p-6">
        <p className="font-semibold">No resume loaded yet.</p>
        <p className="text-sm text-[var(--color-muted)]">Upload one and paste the job post. Every fix below is written for that exact pairing.</p>
        <Link href="/" className="btn-primary inline-block px-5 py-2.5 text-sm">Start with an upload</Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Every fix, one at a time"
        title="Fix list"
        description={<>Tailored for <strong className="text-[var(--color-ink)]">{input?.company}</strong>{input?.role ? <> · {input.role}</> : null}. Work top-down. Hardest first.</>}
        accent="pine"
      />

      <FixList
        resume={input.resume}
        jd={input.jd}
        company={input.company}
        role={input.role}
      />

      {input.resume && input.jd ? (
        <MatchQuality resume={input.resume} jd={input.jd} role={input.role ?? ""} company={input.company ?? ""} />
      ) : null}

      <div className="no-print sticky bottom-4 flex flex-wrap gap-2">
        <Link href="/editor" className="btn-primary block px-6 py-3.5 text-center text-sm sm:inline-block sm:px-8">
          Edit live with AI <Icon name="arrow_forward" />
        </Link>
        <Link href="/jobs" className="btn-secondary block px-6 py-3.5 text-center text-sm sm:inline-block sm:px-8">
          Jobs & letters <Icon name="arrow_forward" />
        </Link>
        <Link href="/builder" className="btn-secondary block px-6 py-3.5 text-center text-sm sm:inline-block sm:px-8">
          Pick a format
        </Link>
      </div>
    </div>
  );
}
