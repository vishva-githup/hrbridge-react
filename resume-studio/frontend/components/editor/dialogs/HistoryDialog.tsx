"use client";
import Link from "next/link";

import {
  api,
  KNOWN_NETWORKS,
  normalizeResume,
  profileUrl,
  SECTION_LABELS,
  snapshotVersion,
  type ResumeVersion,
} from "@/lib/api";
import { Icon } from "@/components/Icon";
import { DownloadMenu } from "@/components/DownloadMenu";
import { FormatSwatches } from "@/components/FormatSwatches";
import { ShareRow } from "@/components/ShareRow";
import { Field } from "@/components/editor/Field";

const inputCls = "field-input";

interface HistoryDialogProps {
  [key: string]: any;
  versions: ResumeVersion[];
}

export function HistoryDialog(p: HistoryDialogProps) {
  const { exportJSON, fileRef, importJSON, pushUndo, resume, role, setResume, setShowHistory, setVersionLabel, setVersions, versionLabel, versions } = p;
  return (
<div className="fixed inset-0 z-50 flex items-end justify-center p-4 sm:items-center" role="dialog" aria-modal="true" aria-label="Version history">
  <button type="button" aria-label="Close version history" onClick={() => setShowHistory(false)} className="absolute inset-0 cursor-default bg-[var(--color-ink)] opacity-40" />
  <div className="relative max-h-[85dvh] w-full max-w-lg overflow-auto rounded-[20px] bg-white p-5 shadow-xl">
    <div className="flex items-start justify-between gap-3">
      <div>
        <h2 className="font-[family-name:var(--font-display)] text-base font-bold">Version history</h2>
        <p className="mt-0.5 text-xs text-[var(--color-muted)]">Local snapshots. Restore any checkpoint in one click. Snapshots stay in this browser.</p>
      </div>
      <button type="button" onClick={() => setShowHistory(false)} className="btn-secondary shrink-0 px-3 py-2 text-xs">Done</button>
    </div>
    <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); setVersions(snapshotVersion(resume, versionLabel || `Snapshot ${versions.length + 1}`)); setVersionLabel(""); }}>
      <input value={versionLabel} onChange={(e) => setVersionLabel(e.target.value)} placeholder="Label, e.g. before a big application" aria-label="Snapshot label" className={inputCls} />
      <button
        type="submit"
        className="btn-secondary min-h-[44px] shrink-0 px-3 py-2 text-xs"
      >
        Save snapshot
      </button>
    </form>
    {versions.length > 0 ? (
      <ul className="mt-3 space-y-2">
        {versions.slice(0, 8).map((v) => (
          <li key={v.id} className="flex items-center justify-between gap-2 rounded-xl bg-[var(--color-paper)] p-2.5 text-xs">
            <span className="min-w-0"><strong>{v.label}</strong> <span className="text-[var(--color-muted)]">{new Date(v.saved_at).toLocaleString()}</span></span>
            <button
              type="button"
              onClick={() => {
                pushUndo("Restore undone");
                setVersions(snapshotVersion(resume, `Before restore ${v.label}`));
                setResume(normalizeResume(v.resume));
                setShowHistory(false);
              }}
              className="min-h-[44px] shrink-0 px-2 font-semibold underline underline-offset-2"
            >
              Restore
            </button>
          </li>
        ))}
      </ul>
    ) : (
      <p className="mt-3 text-xs text-[var(--color-muted)]">No snapshots yet. Save one before a big change and you can always come back.</p>
    )}
    <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-[var(--color-line)] pt-3">
      <span className="text-xs font-semibold text-[var(--color-muted)]">File backup:</span>
      <button type="button" onClick={() => exportJSON()} className="btn-secondary min-h-[44px] px-3 py-1.5 text-xs">
        Export JSON
      </button>
      <label
        htmlFor="editor-json-input"
        role="button"
        className="btn-secondary inline-flex min-h-[44px] cursor-pointer items-center px-3 py-1.5 text-xs"
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            document.getElementById("editor-json-input")?.click();
          }
        }}
        tabIndex={0}
      >
        Import JSON
      </label>
      <input
        id="editor-json-input"
        ref={fileRef}
        type="file"
        accept="application/json,.json"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void importJSON(file);
          e.target.value = "";
        }}
      />
    </div>
  </div>
</div>
  );
}
