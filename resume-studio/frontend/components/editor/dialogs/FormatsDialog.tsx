"use client";
import Link from "next/link";

import {
  api,
  KNOWN_NETWORKS,
  normalizeResume,
  profileUrl,
  SECTION_LABELS,
  snapshotVersion,
  type PageSizeInfo,
  type ThemeInfo,
} from "@/lib/api";
import { Icon } from "@/components/Icon";
import { DownloadMenu } from "@/components/DownloadMenu";
import { FormatSwatches } from "@/components/FormatSwatches";
import { ShareRow } from "@/components/ShareRow";
import { Field } from "@/components/editor/Field";

const inputCls = "field-input";

interface FormatsDialogProps {
  [key: string]: any;
  themes: ThemeInfo[];
  pageSizes: PageSizeInfo[];
}

export function FormatsDialog(p: FormatsDialogProps) {
  const { formatId, formats, pageSize, pageSizes, resume, role, setFormatId, setPageSize, setShowFormats, setThemeId, themeId, themes } = p;
  return (
  <div className="fixed inset-0 z-50 flex items-end justify-center p-4 sm:items-center" role="dialog" aria-modal="true" aria-label="Change design">
    <button type="button" aria-label="Close design picker" onClick={() => setShowFormats(false)} className="absolute inset-0 cursor-default bg-[var(--color-ink)] opacity-40" />
    <div className="relative max-h-[85dvh] w-full max-w-3xl overflow-auto rounded-[20px] bg-white p-5 shadow-xl">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-[family-name:var(--font-display)] text-base font-bold">Change design</h2>
          <p className="mt-0.5 text-xs text-[var(--color-muted)]">The preview updates instantly and shows every line. Page-fit trimming (if set) applies when you download Word; print-to-PDF prints this full preview.</p>
        </div>
        <button type="button" onClick={() => setShowFormats(false)} className="btn-secondary shrink-0 px-3 py-2 text-xs">Done</button>
      </div>
      <div className="mt-4 space-y-4">
        <FormatSwatches
          formats={formats}
          themeId={themeId}
          resume={resume}
          selectedId={formatId}
          onPick={(id) => { setFormatId(id); void api.feedback("format_chosen", id).catch(() => undefined); }}
        />
        <Field label="Theme">
          <select value={themeId} onChange={(e) => { setThemeId(e.target.value); void api.feedback("theme_chosen", e.target.value).catch(() => undefined); }} className={inputCls}>
            {themes.map((t) => (
              <option key={t.id} value={t.id}>{t.name}</option>
            ))}
          </select>
        </Field>
        <Field label="Paper size: preview + download">
          <select value={pageSize} onChange={(e) => setPageSize(e.target.value)} className={inputCls}>
            {(pageSizes.length > 0 ? pageSizes : [{ id: "A4", label: "A4 (210 × 297 mm)" }]).map((p) => (
              <option key={p.id} value={p.id}>{p.label}</option>
            ))}
          </select>
        </Field>
        <Link href="/builder" className="btn-secondary block px-4 py-2 text-center text-sm">
          Open the design gallery <Icon name="arrow_forward" />
        </Link>
      </div>
    </div>
  </div>
  );
}
