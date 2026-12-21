"use client";
import Link from "next/link";

import {
  api,
  KNOWN_NETWORKS,
  normalizeResume,
  profileUrl,
  SECTION_LABELS,
  snapshotVersion,
  type Resume,
} from "@/lib/api";
import { Icon } from "@/components/Icon";
import { DownloadMenu } from "@/components/DownloadMenu";
import { FormatSwatches } from "@/components/FormatSwatches";
import { ShareRow } from "@/components/ShareRow";
import { Field } from "@/components/editor/Field";

const inputCls = "field-input";

interface LinksDialogProps {
  [key: string]: any;
  resume: Resume | null;
}

export function LinksDialog(p: LinksDialogProps) {
  const { patch, resume, role, setShowLinks } = p;
  return (
<div className="fixed inset-0 z-50 flex items-end justify-center p-4 sm:items-center" role="dialog" aria-modal="true" aria-label="Links and profiles">
  <button type="button" aria-label="Close links and profiles" onClick={() => { setShowLinks(false); patch({ profiles: (resume?.profiles ?? []).filter((p) => p.handle?.trim() || p.url?.trim()) }); }} className="absolute inset-0 cursor-default bg-[var(--color-ink)] opacity-40" />
  <div className="relative max-h-[85dvh] w-full max-w-lg overflow-auto rounded-[20px] bg-white p-5 shadow-xl">
    <div className="flex items-start justify-between gap-3">
      <div>
        <h2 className="font-[family-name:var(--font-display)] text-base font-bold">Links and profiles</h2>
        <p className="mt-0.5 text-xs text-[var(--color-muted)]">LinkedIn, GitHub, your portfolio, Scholar, ORCID, and your socials. One link beats three. They render in the header of every format.</p>
      </div>
      <button type="button" onClick={() => { setShowLinks(false); patch({ profiles: (resume?.profiles ?? []).filter((p) => p.handle?.trim() || p.url?.trim()) }); }} className="btn-secondary shrink-0 px-3 py-2 text-xs">Done</button>
    </div>
    <p className="mt-3 text-xs font-semibold text-[var(--color-muted)]">Quick add</p>
    <div className="mt-1.5 flex flex-wrap gap-1.5">
      {["LinkedIn", "GitHub", "Portfolio", "Google Scholar", "ORCID", "YouTube", "Instagram", "TikTok", "Snapchat", "X", "Facebook"].map((network) => {
        const dedicated = network === "LinkedIn" ? Boolean(resume?.linkedin?.trim()) : network === "Portfolio" ? Boolean(resume?.website?.trim()) : false;
        return (
          <button
            key={network}
            type="button"
            disabled={!resume || dedicated || resume.profiles.some((p) => p.network === network)}
            title={dedicated ? (network === "LinkedIn" ? "Your LinkedIn already shows from the contact field" : "Your website already shows from the contact field") : undefined}
            onClick={() => {
              patch({ profiles: [...(resume?.profiles ?? []), { network, handle: "", url: "" }] });
              // Land straight in the new row's handle input.
              window.setTimeout(() => {
                document.querySelector<HTMLInputElement>(`input[aria-label="${network} handle or URL"]`)?.focus();
              }, 60);
            }}
            className="chip border border-[var(--color-line)] bg-white transition-colors hover:border-[var(--color-ink)] disabled:opacity-40"
          >
            + {network}
          </button>
        );
      })}
    </div>
    <p className="mt-1.5 text-xs text-[var(--color-muted)]">Coding and design profiles (LeetCode, HackerRank, Dribbble…) live in each row&apos;s dropdown.</p>
    <div className="mt-2 space-y-2">
      {(resume?.profiles ?? []).map((profile, i) => (
        <div key={i} className="flex gap-2">
          <select
            value={KNOWN_NETWORKS.some((n) => n.id === profile.network) ? profile.network : "Other"}
            onChange={(e) => {
              const profiles = [...(resume?.profiles ?? [])];
              const nextNetwork = e.target.value;
              let nextProfile = { ...profile, network: nextNetwork };
              // Switching networks recomputes the URL from the handle
              // (or moves it into the URL slot for Other) so the old
              // network's link never silently stays in place.
              if (nextNetwork === "Other") {
                nextProfile = { ...nextProfile, handle: "", url: profile.url || profile.handle || "" };
              } else if (profile.handle) {
                nextProfile = { ...nextProfile, url: profileUrl(nextNetwork, profile.handle) };
              }
              profiles[i] = nextProfile;
              patch({ profiles });
            }}
            aria-label="Profile network"
            className={`${inputCls} max-w-40`}
          >
            {KNOWN_NETWORKS.map((n) => (
              <option key={n.id} value={n.id}>{n.label}</option>
            ))}
          </select>
          <input
            value={profile.handle || profile.url}
            onChange={(e) => {
              const raw = e.target.value;
              const profiles = [...(resume?.profiles ?? [])];
              if (/^https?:\/\//i.test(raw.trim()) || profile.network === "Other") {
                profiles[i] = { ...profile, handle: "", url: raw.trim() };
              } else {
                profiles[i] = { ...profile, handle: raw.trim().replace(/^@/, ""), url: profileUrl(profile.network, raw) };
              }
              patch({ profiles });
            }}
            placeholder={KNOWN_NETWORKS.find((n) => n.id === profile.network)?.placeholder ?? "username or full URL"}
            aria-label={`${profile.network || "Profile"} handle or URL`}
            className={inputCls}
          />
          <button
            type="button"
            aria-label="Remove profile"
            onClick={() => patch({ profiles: (resume?.profiles ?? []).filter((_, j) => j !== i) })}
            className="btn-secondary shrink-0 px-3 text-sm"
          >
            <Icon name="close" />
          </button>
        </div>
      ))}
    </div>
    {(resume?.profiles ?? []).length === 0 ? (
      <p className="mt-2 text-xs text-[var(--color-muted)]">No links yet. Add the one that proves your field.</p>
    ) : null}
  </div>
</div>
  );
}
