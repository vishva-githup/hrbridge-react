"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { api, getToken, setToken } from "@/lib/api";

/**
 * Upfront account gate for pages whose core calls require sign-in.
 * Returns true once residency is proven. Signed-out visitors go straight
 * to signup (with ?next= preserving the path AND query) instead of
 * mounting, firing a gated call, and bouncing mid-paint. A present token
 * is verified: a dead token clears and redirects, while a transient
 * network failure keeps the user in (their pages surface their own
 * errors, and local editing must keep working offline).
 * First paint is identical server and client, so hydration stays clean.
 */
export function useRequireAuth(): boolean {
  const router = useRouter();
  const pathname = usePathname();
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let active = true;
    const id = requestAnimationFrame(() => {
      void (async () => {
        const dest = pathname + (typeof window !== "undefined" ? window.location.search : "");
        if (!getToken()) {
          if (active) router.replace(`/signup?next=${encodeURIComponent(dest)}`);
          return;
        }
        try {
          await api.auth.me();
          if (active) setReady(true);
        } catch (err) {
          const msg = err instanceof Error ? err.message : "";
          if (/sign in|unauthorized|401|403/i.test(msg)) {
            setToken("");
            if (active) router.replace(`/signup?next=${encodeURIComponent(dest)}`);
          } else if (active) {
            setReady(true);
          }
        }
      })();
    });
    return () => {
      active = false;
      cancelAnimationFrame(id);
    };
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
