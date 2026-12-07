"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { AuthGateFallback, useRequireAuth } from "@/components/RequireAuth";

/**
 * /score is gone — score, breakdown and fixes all live on the dashboard
 * now. This route only catches bookmarks and old links.
 */
export default function ScoreRedirect() {
  const router = useRouter();
  const authed = useRequireAuth();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    const id = requestAnimationFrame(() => setMounted(true));
    return () => cancelAnimationFrame(id);
  }, []);

  useEffect(() => {
    if (mounted && authed) router.replace("/dashboard");
  }, [mounted, authed, router]);

  if (!authed) return <AuthGateFallback />;
  return (
    <div className="card space-y-3 p-6 text-center">
      <p className="font-semibold">Scoring moved to your dashboard.</p>
      <p className="text-sm text-[var(--color-muted)]">Taking you there…</p>
      <Link href="/dashboard" className="btn-primary inline-block px-5 py-2.5 text-sm">Go to dashboard</Link>
    </div>
  );
}
