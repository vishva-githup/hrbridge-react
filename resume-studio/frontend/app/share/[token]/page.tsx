"use client";

import Link from "next/link";
import { use, useEffect, useState } from "react";

import { api, type Resume } from "@/lib/api";

/** Public share view: renders a snapshot snapshot without editing. */
export default function SharePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const [data, setData] = useState<{ resume: Resume; format_id: string; theme_id: string; views: number } | null>(null);
  const [html, setHtml] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const shared = await api.sharedGet(token);
        if (!active) return;
        setData(shared);
        const rendered = await api.render(shared.resume, shared.format_id, shared.theme_id);
        if (!active) return;
        setHtml(rendered.html);
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : "Share link not found");
      }
    })();
    return () => {
      active = false;
    };
  }, [token]);

  if (error) {
    return (
      <div className="card space-y-3 p-6">
        <p className="font-semibold">This share link didn&apos;t open.</p>
        <p className="text-sm text-[var(--color-muted)]">{error}</p>
        <Link href="/dashboard" className="btn-primary inline-block px-5 py-2.5 text-sm">Open library</Link>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="no-print flex flex-wrap items-center gap-3">
        <p className="chip" style={{ background: "var(--color-pine-deep)", color: "#fff" }}>HRBridge shared resume {data ? `· ${data.views} views` : ""}</p>
        <Link href="/" className="btn-secondary ml-auto px-4 py-2 text-sm">Make your own</Link>
        <button onClick={() => window.print()} className="btn-secondary px-4 py-2 text-sm">Print / PDF</button>
      </div>
      <section className="card overflow-hidden">
        <div className="bg-white p-5 sm:p-10">
          {html ? <div dangerouslySetInnerHTML={{ __html: html }} /> : <div className="h-96 animate-pulse rounded-xl bg-neutral-100" />}
        </div>
      </section>
    </div>
  );
}
