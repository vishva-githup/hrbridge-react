"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { getToken } from "@/lib/api";

/**
 * Upfront account gate for pages whose core calls require sign-in.
 * Returns true once residency is proven. Signed-out visitors go straight
 * to signup (with ?next=) instead of mounting, firing a gated call, and
 * bouncing to login mid-paint. First paint is identical server and
 * client, so hydration stays clean.
 */
export function useRequireAuth(): boolean {
  const router = useRouter();
  const pathname = usePathname();
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const id = requestAnimationFrame(() => {
      if (!getToken()) {
        router.replace(`/signup?next=${encodeURIComponent(pathname)}`);
        return;
      }
      setReady(true);
    });
    return () => cancelAnimationFrame(id);
  }, [pathname, router]);

  return ready;
}

/** Full-page skeleton shown while residency is unproven. */
export function AuthGateFallback() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Checking sign-in">
      <div className="card h-32 animate-pulse" />
      <div className="card h-64 animate-pulse" />
    </div>
  );
}
