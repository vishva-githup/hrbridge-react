"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  { href: "/admin", label: "Overview" },
  { href: "/admin/users", label: "Users" },
  { href: "/admin/activity", label: "Activity" },
  { href: "/admin/providers", label: "AI providers" },
  { href: "/admin/jobs", label: "Job board" },
];

export function AdminTabs() {
  const pathname = usePathname();
  return (
    <nav aria-label="Admin" className="flex flex-wrap gap-1.5">
      {TABS.map((t) => {
        const current = pathname === t.href;
        return (
          <Link
            key={t.href}
            href={t.href}
            aria-current={current ? "page" : undefined}
            className="chip transition-colors"
            style={current ? { background: "var(--color-ink)", color: "#fff" } : { background: "#fff", color: "var(--color-ink)" }}
          >
            {t.label}
          </Link>
        );
      })}
      <Link href="/dashboard" className="chip transition-colors" style={{ background: "transparent", color: "var(--color-muted)" }}>
        ← Back to app
      </Link>
    </nav>
  );
}
