"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";

import {
  api,
  blankResume,
  DEFAULT_RECIPE,
  loadLocal,
  normalizeResume,
  SECTION_LABELS,
  type FormatInfo,
  type FormatRecipe,
  type LayoutFamily,
  type SkillsStyle,
  type ThemeInfo,
} from "@/lib/api";
import { Icon } from "@/components/Icon";
import { AuthGateFallback, useRequireAuth } from "@/components/RequireAuth";
import { PageHeader } from "@/components/PageHeader";
import { useRovingRadio } from "@/components/useRovingRadio";

const LAYOUTS: Array<{ id: LayoutFamily; label: string; hint: string }> = [
  { id: "classic", label: "Classic", hint: "Single column, safest parse" },
  { id: "banner", label: "Banner", hint: "Full-width header band" },
  { id: "grid", label: "Grid", hint: "Left rule, airy spacing" },
  { id: "academic", label: "Academic", hint: "Centered serif, education first" },
  { id: "sidebar", label: "Sidebar", hint: "Left rail. Creative, some ATS risk" },
  { id: "columns", label: "Columns", hint: "Banner + side rail. Dense, some ATS risk" },
];

const ALL_SECTIONS = ["summary", "highlights", "skills", "skills_grid", "experience", "experience_federal", "projects", "education", "certs", "courses", "publications", "awards", "languages", "scholar"];

// Extra sections beyond the classic set, with a one-line why.
const SECTION_HINTS: Record<string, string> = {
  highlights: "Metric-first bullets, XYZ style",
  skills_grid: "Two-column skills, reading order kept",
  experience_federal: "Duty-heavy block with hours and context",
};

const SUMMARY_PRESETS = ["Professional Summary", "Highlights", "Executive Brief", "Career Snapshot"];

/**
 * Format Studio: design a format as a recipe (never raw HTML), preview it
 * live on your own resume, then publish. Public means explicit consent:
 * the format lists for everybody, badged as community, ordered by votes.
 * Private means only your browser key ever sees it.
 */
export default function StudioPage() {
  const [initial] = useState(() => (typeof window === "undefined" ? null : loadLocal()));
  const resume = useMemo(
    () => (initial?.resume ? normalizeResume(initial.resume) : blankResume()),
    [initial],
  );
  const [recipe, setRecipe] = useState<FormatRecipe>(DEFAULT_RECIPE);
  const [name, setName] = useState("");
  const [bestFor, setBestFor] = useState("");
  const [description, setDescription] = useState("");
  const [sharePublic, setSharePublic] = useState(false);
  const [career, setCareer] = useState("general");
  const [careers, setCareers] = useState<Record<string, string>>({});
  const [formats, setFormats] = useState<FormatInfo[]>([]);
  const [listsFailed, setListsFailed] = useState(false);
  const [listsTick, setListsTick] = useState(0);
  const [startingFrom, setStartingFrom] = useState<string | null>(null);
  const [loadingRecipe, setLoadingRecipe] = useState(false);
  const [themes, setThemes] = useState<ThemeInfo[]>([]);
  const [themeId, setThemeId] = useState("minimal");
  const [html, setHtml] = useState("");
  const previewWrapRef = useRef<HTMLDivElement>(null);
  const previewInnerRef = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState({ scale: 1, height: 0 });
  const [publishing, setPublishing] = useState(false);
  const [published, setPublished] = useState<{ id: string; public: boolean } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [layoutGroupRef, onLayoutKeys, layoutTabIndex] = useRovingRadio(
    LAYOUTS.map((layout) => layout.id),
    (id) => setRecipe({ ...recipe, layout: id }),
  );
  const authed = useRequireAuth();

  useEffect(() => {
    if (!authed) return;
    let active = true;
    void api
      .render(resume, "harvard", themeId, null, "", recipe)
      .then((r) => { if (!active) return; setHtml(r.html); setError(null); })
      .catch((err: unknown) => {
        if (!active) return;
        // Clear stale HTML: the old recipe's preview must not sit labelled
        // as the current recipe after a failed render.
        setHtml("");
        setError(err instanceof Error ? err.message : "Preview failed");
      });
    return () => {
      active = false;
    };
  }, [resume, recipe, themeId, authed]);

  useEffect(() => {
    if (!authed) return;
    let active = true;
    void (async () => {
      try {
        const [f, t] = await Promise.all([api.formats(), api.themes()]);
        if (!active) return;
        setFormats(f.formats);
        setCareers(f.careers ?? {});
        setThemes(t.themes);
        setListsFailed(false);
      } catch {
        if (active) setListsFailed(true);
      }
    })();
    return () => {
      active = false;
    };
  }, [authed, listsTick]);

  const startFrom = async (formatId: string) => {
    if (!formatId) return;
    setLoadingRecipe(true);
    setError(null);
    try {
      const detail = await api.formatRecipe(formatId);
      setRecipe({
        layout: detail.recipe.layout,
        order: [...detail.recipe.order],
        skills_style: detail.recipe.skills_style,
        summary_title: detail.recipe.summary_title,
        compact: detail.recipe.compact,
      });
      setStartingFrom(detail.name);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load that format's recipe");
    } finally {
      setLoadingRecipe(false);
    }
  };

  const resetRecipe = () => {
    setRecipe(DEFAULT_RECIPE);
    setStartingFrom(null);
  };

  useEffect(() => {
    const measure = () => {
      const wrap = previewWrapRef.current;
      const inner = previewInnerRef.current;
      if (!wrap || !inner) return;
      const scale = Math.min(1, wrap.clientWidth / 800);
      const height = inner.scrollHeight * scale;
      setFit((prev) => (prev.scale === scale && prev.height === height ? prev : { scale, height }));
    };
    const id = requestAnimationFrame(measure);
    window.addEventListener("resize", measure);
    return () => {
      cancelAnimationFrame(id);
      window.removeEventListener("resize", measure);
    };
  }, [html]);

  const move = (index: number, delta: number) => {
    const order = [...recipe.order];
    const next = index + delta;
    if (next < 0 || next >= order.length) return;
    [order[index], order[next]] = [order[next], order[index]];
    setRecipe({ ...recipe, order });
  };

  const toggleSection = (key: string) => {
    if (recipe.order.includes(key) && recipe.order.length <= 1) {
      setError("A format needs at least one section. Add another section before removing this one.");
      return;
    }
    setError(null);
    const order = recipe.order.includes(key)
      ? recipe.order.filter((k) => k !== key)
      : [...recipe.order, key];
    setRecipe({ ...recipe, order });
  };

  const publish = async () => {
    if (recipe.order.length === 0) {
      setError("Add at least one section before publishing. An empty format renders an empty resume.");
      return;
    }
    setPublishing(true);
    setError(null);
    setPublished(null);
    try {
      const result = await api.submitCustomFormat({
        name, best_for: bestFor, description, recipe, public: sharePublic, career,
      });
      setPublished(result);
      void api.feedback("format_chosen", result.id).catch(() => undefined);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Publish failed");
    } finally {
      setPublishing(false);
    }
  };

  // Any edit after publishing unpublishes the success note: "Live in the
  // gallery" must never describe a recipe that has since changed.
  useEffect(() => {
    const id = requestAnimationFrame(() => setPublished(null));
    return () => cancelAnimationFrame(id);
  }, [recipe, name, bestFor, description, sharePublic, career, themeId]);

  const risky = recipe.layout === "sidebar" || recipe.layout === "columns";

  if (!authed) return <AuthGateFallback />;

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Design"
        title="Format Studio"
        description="Design a format from your own resume and share it with everyone, with your explicit consent. Recipes can never inject markup or break export: they render through the same sanitized engine as built-ins."
        accent="pine"
      />

      {error ? (
        <div role="alert" className="rounded-xl border-2 border-[var(--color-ember)] bg-white px-4 py-3 text-sm text-[var(--color-ember-deep)]">{error}</div>
      ) : null}

      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
        <div className="no-print min-w-0 space-y-4">
          <section className="card p-5">
            <h2 className="font-[family-name:var(--font-display)] text-base font-bold">Start from</h2>
            <p className="mt-0.5 text-xs text-[var(--color-muted)]">Clone any gallery format, including the new role recipes, then make it yours.</p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <select
                aria-label="Start from an existing format"
                value=""
                onChange={(e) => void startFrom(e.target.value)}
                disabled={loadingRecipe || formats.length === 0}
                className="field-input min-w-0 flex-1"
              >
                <option value="">{formats.length === 0 ? (listsFailed ? "Formats unavailable" : "Loading formats…") : `${formats.length} formats. Pick one to clone`}</option>
                {formats.map((f) => (
                  <option key={f.id} value={f.id}>{f.name} · {f.best_for}</option>
                ))}
              </select>
              {startingFrom ? (
                <button type="button" onClick={resetRecipe} className="btn-secondary shrink-0 px-3 py-2 text-xs">
                  Blank canvas
                </button>
              ) : null}
              {listsFailed && formats.length === 0 ? (
                <button type="button" onClick={() => setListsTick((t) => t + 1)} className="btn-secondary min-h-[44px] shrink-0 px-3 py-2 text-xs">
                  Try again
                </button>
              ) : null}
            </div>
            {startingFrom ? (
              <p className="mt-2 text-xs font-semibold text-[var(--color-pine-deep)]">
                Cloning <strong>{startingFrom}</strong>. Your saves and publishes are always under your own new name.
              </p>
            ) : null}
          </section>

          <section className="card p-5">
            <h2 className="font-[family-name:var(--font-display)] text-base font-bold">Layout family</h2>
            <div className="mt-3 grid grid-cols-2 gap-2" role="radiogroup" aria-label="Layout family" tabIndex={-1} ref={layoutGroupRef} onKeyDown={onLayoutKeys}>
              {LAYOUTS.map((layout) => (
                <button
                  key={layout.id}
                  role="radio"
                  aria-checked={recipe.layout === layout.id}
                  tabIndex={layoutTabIndex(layout.id, recipe.layout)}
                  onClick={() => setRecipe({ ...recipe, layout: layout.id })}
                  className="rounded-xl border p-3 text-left text-sm"
                  style={recipe.layout === layout.id ? { borderColor: "var(--color-ink)", borderWidth: 2 } : { borderColor: "var(--color-line)" }}
                >
                  <span className="font-bold">{layout.label}</span>
                  <span className="block text-xs text-[var(--color-muted)]">{layout.hint}</span>
                </button>
              ))}
            </div>
            {risky ? (
              <p className="mt-2 text-xs font-semibold text-[var(--color-ember-deep)]">
                ⚠ Rail layouts can confuse older parsers. The gallery will badge this format Creative, like built-in rail formats.
              </p>
            ) : null}
          </section>

          <section className="card p-5">
            <h2 className="font-[family-name:var(--font-display)] text-base font-bold">Section order</h2>
            <p className="mt-0.5 text-xs text-[var(--color-muted)]">Top to bottom. Unchecked sections are dropped from this format.</p>
            <ol className="mt-3 space-y-1.5">
              {recipe.order.map((key, i) => (
                <li key={key} className="flex items-center gap-2 rounded-xl bg-[var(--color-paper)] px-3 py-2 text-sm">
                  <span className="font-bold">{SECTION_LABELS[key] ?? key}</span>
                  <span className="ml-auto flex gap-1">
                    <button onClick={() => move(i, -1)} disabled={i === 0} aria-label={`Move ${key} up`} className="btn-secondary px-2 py-0.5 text-xs disabled:opacity-40"><Icon name="arrow_upward" /></button>
                    <button onClick={() => move(i, 1)} disabled={i === recipe.order.length - 1} aria-label={`Move ${key} down`} className="btn-secondary px-2 py-0.5 text-xs disabled:opacity-40"><Icon name="arrow_downward" /></button>
                    <button onClick={() => toggleSection(key)} aria-label={`Remove ${key}`} className="btn-secondary px-2 py-0.5 text-xs"><Icon name="close" /></button>
                  </span>
                </li>
              ))}
            </ol>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {ALL_SECTIONS.filter((s) => !recipe.order.includes(s)).map((s) => (
                <button
                  key={s}
                  onClick={() => toggleSection(s)}
                  title={SECTION_HINTS[s] ?? SECTION_LABELS[s]}
                  className="chip border border-[var(--color-line)] bg-white text-xs"
                >
                  + {SECTION_LABELS[s]}
                </button>
              ))}
            </div>
          </section>

          <section className="card space-y-3 p-5">
            <h2 className="font-[family-name:var(--font-display)] text-base font-bold">Details</h2>
            <label className="block">
              <span className="text-xs font-semibold text-[var(--color-muted)]">Preview theme</span>
              <select
                value={themeId}
                onChange={(e) => setThemeId(e.target.value)}
                className="field-input mt-1"
              >
                {themes.length === 0 ? (
                  <option value="minimal">Minimal Mono</option>
                ) : (
                  themes.map((t) => (
                    <option key={t.id} value={t.id}>{t.name}: {t.best_for}</option>
                  ))
                )}
              </select>
            </label>
            <label className="block">
              <span className="text-xs font-semibold text-[var(--color-muted)]">Skills style</span>
              <select
                value={recipe.skills_style}
                onChange={(e) => setRecipe({ ...recipe, skills_style: e.target.value as SkillsStyle })}
                className="field-input mt-1"
              >
                <option value="chips">Chips (bold, modern)</option>
                <option value="grid">Two-column grid (reading order kept)</option>
                <option value="inline">Single line (densest)</option>
              </select>
            </label>
            <label className="block">
              <span className="text-xs font-semibold text-[var(--color-muted)]">Summary heading</span>
              <input
                value={recipe.summary_title}
                onChange={(e) => setRecipe({ ...recipe, summary_title: e.target.value })}
                maxLength={40}
                className="field-input mt-1"
              />
              <span className="mt-1.5 flex flex-wrap gap-1.5">
                {SUMMARY_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setRecipe({ ...recipe, summary_title: preset })}
                    aria-pressed={recipe.summary_title === preset}
                    className="chip text-xs transition-colors"
                    style={recipe.summary_title === preset ? { background: "var(--color-pine)", color: "#fff" } : { background: "var(--color-paper-deep)", color: "var(--color-ink)" }}
                  >
                    {preset}
                  </button>
                ))}
              </span>
            </label>
            <label className="flex min-h-[44px] items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={recipe.compact}
                onChange={(e) => setRecipe({ ...recipe, compact: e.target.checked })}
                className="h-6 w-6 shrink-0"
              />
              Compact experience (3 bullets per role max)
            </label>
          </section>

          <section className="card space-y-3 p-5">
            <h2 className="font-[family-name:var(--font-display)] text-base font-bold">Publish</h2>
            <label className="block">
              <span className="text-xs font-semibold text-[var(--color-muted)]">Format name</span>
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Fresher Dense" maxLength={60} className="field-input mt-1" />
            </label>
            <label className="block">
              <span className="text-xs font-semibold text-[var(--color-muted)]">Best for</span>
              <input value={bestFor} onChange={(e) => setBestFor(e.target.value)} placeholder="e.g. Campus placements" maxLength={80} className="field-input mt-1" />
            </label>
            <label className="block">
              <span className="text-xs font-semibold text-[var(--color-muted)]">Career shelf</span>
              <select value={career} onChange={(e) => setCareer(e.target.value)} className="field-input mt-1">
                {Object.keys(careers).length === 0 ? (
                  <option value="general">General / cross-functional</option>
                ) : (
                  Object.entries(careers).map(([id, label]) => (
                    <option key={id} value={id}>{label}</option>
                  ))
                )}
              </select>
            </label>
            <label className="block">
              <span className="text-xs font-semibold text-[var(--color-muted)]">Description</span>
              <textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={2} maxLength={280} className="field-input mt-1" />
            </label>
            <label className="flex cursor-pointer items-start gap-2 rounded-xl border border-[var(--color-line)] p-3 text-sm">
              <input
                type="checkbox"
                checked={sharePublic}
                onChange={(e) => setSharePublic(e.target.checked)}
                className="mt-1 h-6 w-6 shrink-0"
              />
              <span>
                <strong>Share with everybody.</strong> Only check this if you consent to this format listing in the gallery
                for all users, badged as community. Unchecked means only your browser ever sees it.
              </span>
            </label>
            <button
              onClick={publish}
              disabled={!name.trim() || publishing || recipe.order.length === 0}
              title={recipe.order.length === 0 ? "Add at least one section first" : undefined}
              className="btn-primary px-5 py-2.5 text-sm disabled:opacity-50"
            >
              {publishing ? "Publishing…" : sharePublic ? "Publish for everybody" : "Save as my private format"}
            </button>
            {published ? (
              <div className="flex flex-wrap items-center gap-3">
                <p className="text-sm font-semibold" style={{ color: "var(--color-pine-deep)" }}>
                  <Icon name="check" /> {published.public ? "Live in the gallery for everybody." : "Saved. Only you can see it."}{" "}
                  <Link href={`/builder?format=${encodeURIComponent(published.id)}`} className="underline underline-offset-2">Open it in the gallery <Icon name="arrow_forward" /></Link>
                </p>
                <button
                  type="button"
                  disabled={publishing}
                  onClick={() => {
                    if (!window.confirm(`Delete this format (${name.trim() || published.id})? It disappears from the gallery immediately.`)) return;
                    setPublishing(true);
                    void api.deleteCustomFormat(published.id)
                      .then(() => { setPublished(null); setError(null); })
                      .catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not delete this format."))
                      .finally(() => setPublishing(false));
                  }}
                  className="btn-secondary min-h-[44px] px-3 py-1.5 text-xs text-[var(--color-ember-deep)] disabled:opacity-50"
                >
                  Delete this format
                </button>
              </div>
            ) : null}
          </section>
        </div>

        <div className="min-w-0 lg:sticky lg:top-20">
          <section aria-label="Format preview" className="card overflow-hidden">
            <div className="border-b border-[var(--color-line)] px-5 py-3">
              <p className="text-xs font-bold tracking-widest text-[var(--color-ink-soft)] uppercase">Live preview: your recipe</p>
            </div>
            <div className="bg-white p-5 sm:p-8">
              {html ? (
                <div ref={previewWrapRef} style={fit.height > 0 ? { height: fit.height } : undefined}>
                  <div
                    ref={previewInnerRef}
                    style={{ width: 800, maxWidth: "none", transform: `scale(${fit.scale})`, transformOrigin: "top left" }}
                    dangerouslySetInnerHTML={{ __html: html }}
                  />
                </div>
              ) : (
                <div className="h-96 animate-pulse rounded-xl bg-neutral-100" />
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
