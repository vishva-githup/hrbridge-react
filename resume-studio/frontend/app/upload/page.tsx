"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { AuthGateFallback, useRequireAuth } from "@/components/RequireAuth";

/**
 * Explicit /upload alias: intake lives in the dashboard Start tile.
 */
export default function UploadRedirect() {
  const router = useRouter();
  const authed = useRequireAuth();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    const id = requestAnimationFrame(() => setMounted(true));
    return () => cancelAnimationFrame(id);
  }, []);

  useEffect(() => {
    if (mounted && authed) router.replace("/dashboard#start");
  }, [mounted, authed, router]);

  if (!authed) return <AuthGateFallback />;
  return (
    <div className="card space-y-3 p-6 text-center">
      <p className="font-semibold">Upload lives on your dashboard.</p>
      <p className="text-sm text-[var(--color-muted)]">Taking you to the Start tile…</p>
      <Link href="/dashboard#start" className="btn-primary inline-block px-5 py-2.5 text-sm">Go to upload</Link>
    </div>
  );
}
