"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";

import { api, blankResumeFromProfile, loadLocal, saveFormatChoice, saveLocal, type FormatInfo, type Resume } from "@/lib/api";
import { AuthGateFallback, useRequireAuth } from "@/components/RequireAuth";
import { PageHeader } from "@/components/PageHeader";
import { hasResumeContent, SAMPLE_RESUME } from "@/lib/sample";
import { Icon } from "@/components/Icon";

/**
 * Full-page format preview: the tile's thumbnail at reading size, so the
 * layout can actually be judged. From here the flow continues two ways —
 * "Edit your details" opens the editor, "Use this format" opens the
 * gallery with this format preselected.
 */
function PreviewInner() {
  const authed = useRequireAuth();
  const router = useRouter();
  const params = useSearchParams();
  const formatId = params.get("format") ?? "";
  const themeId = params.get("theme") ?? "hrbridge";

  const [formats, setFormats] = useState<FormatInfo[]>([]);
  const [html, setHtml] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  const local = typeof window === "undefined" ? null : loadLocal();
  const showingSample = !hasResumeContent(local?.resume);
  const resume: Resume = showingSample ? SAMPLE_RESUME : (local?.resume as Resume);
  const format = formats.find((f) => f.id === formatId) ?? null;

  // Reset the sheet when the target changes, without setState-in-effect:
  // derive during render (previous-value pattern, same as DocPreview).
  const renderKey = `${formatId}:${themeId}:${showingSample}`;
  const [lastKey, setLastKey] = useState(renderKey);
  if (renderKey !== lastKey) {
    setLastKey(renderKey);
    setHtml(null);
    setFailed(false);
  }

  useEffect(() => {
    let active = true;
    void api.formats().then((f) => active && setFormats(f.formats)).catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!authed || !formatId) return;
    let active = true;
    void api.render(resume, formatId, themeId).then(
      (r) => active && setHtml(r.html),
      () => active && setFailed(true),
    );
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- render once per format/theme/resume identity
  }, [authed, formatId, themeId, showingSample]);

  const editDetails = () => {
    if (!showingSample) {
      router.push("/editor");
      return;
    }
    // No resume of your own yet. Prefer your saved profile facts over the
    // sample: the sample is only the last resort, and only on explicit click.
    void (async () => {
      try {
        const profile = await api.profile.get();
        const hasProfile = Boolean(
          profile && (profile.phone?.trim() || profile.location?.trim() || profile.summary?.trim() ||
            (profile.skills?.length ?? 0) > 0 || (profile.experience?.length ?? 0) > 0),
        );
        const current = loadLocal();
        if (hasProfile && profile) {
          saveLocal(blankResumeFromProfile(profile), current?.jd ?? "", current?.company ?? "", current?.role ?? "");
        } else {
          saveLocal(SAMPLE_RESUME, current?.jd ?? "", current?.company ?? "", current?.role ?? "");
        }
      } catch {
        const current = loadLocal();
        saveLocal(SAMPLE_RESUME, current?.jd ?? "", current?.company ?? "", current?.role ?? "");
      }
      router.push("/editor");
    })();
  };

  const useFormat = () => {
    if (!format) return;
    // Remember the choice so the builder opens with it preselected —
    // the gallery is a showroom, not the destination.
    saveFormatChoice(format.id);
    if (showingSample) {
      // No content of their own yet: the sample becomes the working draft
      // (explicit click = consent) and the editor is where details go in.
      // The saved format choice waits in the builder for when they're done.
      const current = loadLocal();
      saveLocal(SAMPLE_RESUME, current?.jd ?? "", current?.company ?? "", current?.role ?? "");
      router.push("/editor");
    } else {
      router.push(`/builder?format=${format.id}`);
    }
  };

  if (!authed) return <AuthGateFallback />;

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Format preview"
        title={format ? format.name : "Resume preview"}
        description={
          showingSample
            ? "Sample content, so the layout can be judged. Your details replace it in the editor. Nothing here is presented as you."
            : "Your resume, rendered full-page. What you see is what the DOCX carries."
        }
        accent="pine"
      />

      <div className="no-print flex flex-wrap gap-2">
        <button onClick={editDetails} className="btn-primary px-5 py-2.5 text-sm">
          Edit your details <Icon name="arrow_forward" />
        </button>
        {format ? (
          <button onClick={useFormat} className="btn-secondary px-5 py-2.5 text-sm">
            Use this format
          </button>
        ) : null}
        <Link href="/builder" className="btn-secondary px-5 py-2.5 text-sm"><Icon name="arrow_back" /> All formats</Link>
      </div>

      {failed ? (
        <div role="alert" className="card p-6 text-sm text-[var(--color-ember-deep)]">
          Preview unavailable for this format right now. Try the gallery instead.
        </div>
      ) : html ? (
        <div className="card mx-auto w-full max-w-3xl overflow-x-auto p-4 sm:p-8">
          {showingSample ? (
            <p className="mb-3 inline-block rounded-full px-3 py-1 text-[11px] font-bold uppercase tracking-wide" style={{ background: "var(--color-marigold-deep)", color: "#fff" }}>
              Sample content
            </p>
          ) : null}
          <div dangerouslySetInnerHTML={{ __html: html }} />
        </div>
      ) : (
        <div className="card mx-auto flex h-96 w-full max-w-3xl animate-pulse items-center justify-center text-sm text-[var(--color-muted)]" role="status" aria-busy="true" aria-label="Loading preview">
          Rendering full page…
        </div>
      )}
    </div>
  );
}

export default function PreviewPage() {
  return (
    <Suspense fallback={<div className="card p-6 text-sm text-[var(--color-muted)]">Loading preview…</div>}>
      <PreviewInner />
    </Suspense>
  );
}
