"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { UI_SPRING } from "@/lib/motion";

import { api, loadLocal, markMilestone, takeFormatChoice, type FormatInfo, type Recommendation, type Resume, type ThemeInfo } from "@/lib/api";
import { resumeFingerprint, hasResumeContent, isSampleResume, SAMPLE_RESUME } from "@/lib/sample";
import { Icon } from "@/components/Icon";
import { PageHeader } from "@/components/PageHeader";
import { AuthGateFallback, useRequireAuth } from "@/components/RequireAuth";
import { DownloadMenu } from "@/components/DownloadMenu";
import { Magnet } from "@/components/bits/Magnet";
import { useRovingRadio } from "@/components/useRovingRadio";

/**
 * The design studio: format gallery with live mini-thumbnails, theme
 * swatches, and a sticky side-by-side preview. Thumbnails are real renders
 * scaled down — what you see is what the DOCX carries.
 */
export default function BuilderPage() {
  const [input] = useState(() => (typeof window === "undefined" ? null : loadLocal()));
  const resume = input?.resume ?? null;
  const jd = input?.jd ?? "";
  // Sample-backed gallery: with no resume content loaded, every format still
  // renders — against labeled sample data, never presented as the user's.
  // A blank-but-present draft counts as no content: rendering the emptiness
  // in 61 tiles helps nobody. Module-level so the identity is stable.
  const usingSample = !hasResumeContent(resume) || isSampleResume(resume);
  const displayResume: Resume = useMemo(() => (hasResumeContent(resume) ? resume : SAMPLE_RESUME), [resume]);
  const [formats, setFormats] = useState<FormatInfo[]>([]);
  const [themes, setThemes] = useState<ThemeInfo[]>([]);
  const [formatId, setFormatId] = useState("bridge");
  const [themeId, setThemeId] = useState("hrbridge");
  const [recommendation, setRecommendation] = useState<Recommendation | null>(null);
  const [formatFilter, setFormatFilter] = useState<"all" | "safe" | "creative" | "community">("all");

  const visibleFormats = useMemo(() => formats.filter((f) =>
    formatFilter === "all" ? true
    : formatFilter === "community" ? f.community
    : formatFilter === "safe" ? f.ats_safe : !f.ats_safe,
  ), [formats, formatFilter]);
  const safeCount = formats.filter((f) => f.ats_safe).length;
  const communityCount = formats.filter((f) => f.community).length;
  // Start-with-4: recommender top pick + one safe classic + one modern
  // banner + one expressive creative. The full gallery stays one click
  // away — 4 honest choices first, 61 when asked for.
  const [showAll, setShowAll] = useState(false);
  const recommended = useMemo(() => {
    if (formats.length === 0) return [];
    const top = formats.some((f) => f.id === (recommendation?.format_id ?? formatId))
      ? (recommendation?.format_id ?? formatId)
      : "bridge";
    const picks: string[] = [top];
    const take = (pred: (f: FormatInfo) => boolean) => {
      const hit = formats.find((f) => pred(f) && !picks.includes(f.id));
      if (hit) picks.push(hit.id);
    };
    take((f) => f.ats_safe && f.layout === "classic");
    take((f) => f.ats_safe && f.layout === "banner");
    take((f) => !f.ats_safe);
    for (const f of formats) {
      if (picks.length >= 4) break;
      if (!picks.includes(f.id)) picks.push(f.id);
    }
    return picks
      .map((id) => formats.find((f) => f.id === id))
      .filter((f): f is FormatInfo => Boolean(f));
  }, [formats, recommendation, formatId]);
  const displayed = showAll ? visibleFormats : recommended;
  // A pick the user makes while the recommendation is still in flight must
  // win over the late response.
  const userPickedRef = useRef({ format: false, theme: false });
  // Arrow-key radiogroups (WAI-APG): arrows move and select, Home/End jump,
  // only the checked option is a tab stop.
  const [formatGroupRef, onFormatKeys, formatTabIndex] = useRovingRadio(
    displayed.map((f) => f.id),
    (id) => { userPickedRef.current.format = true; setFormatId(id); },
  );
  const [themeGroupRef, onThemeKeys, themeTabIndex] = useRovingRadio(
    themes.map((t) => t.id),
    (id) => { userPickedRef.current.theme = true; setThemeId(id); },
  );
  const [upvoted, setUpvoted] = useState<Record<string, boolean>>({});
  const [upvoteBusy, setUpvoteBusy] = useState<Record<string, boolean>>({});
  const [loadTick, setLoadTick] = useState(0);
  const [renderTick, setRenderTick] = useState(0);
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  const [fullHtml, setFullHtml] = useState("");
  const [error, setError] = useState<string | null>(null);
  const authed = useRequireAuth();
  const reduceMotion = useReducedMotion();
  // Deep link from the format preview (?format=id): wins over the
  // recommendation, but only when it names a real format.
  const pendingFormat = useRef<string | null>(null);
  useEffect(() => {
    if (typeof window === "undefined") return;
    const id = new URLSearchParams(window.location.search).get("format");
    if (id) pendingFormat.current = id;
  }, []);

  useEffect(() => {
    if (!authed) return;
    let active = true;
    void (async () => {
      try {
        const [f, t] = await Promise.all([api.formats(), api.themes()]);
        if (!active) return;
        setFormats(f.formats);
        setThemes(t.themes);
        setError(null);
        const deep = pendingFormat.current;
        let useDeep = false;
        if (deep && f.formats.some((format) => format.id === deep)) {
          setFormatId(deep);
          pendingFormat.current = null;
          useDeep = true;
        } else {
          // One-shot handoff from the preview's "Use this format": an
          // explicit choice the user made, so it outranks the recommendation.
          // Consumed on use — it must never override future recommendations.
          const saved = takeFormatChoice((id) => f.formats.some((format) => format.id === id));
          if (saved) {
            setFormatId(saved);
            useDeep = true;
          }
        }
        if (input?.resume) {
          try {
            const rec = await api.recommend(input.resume, input.jd, input.company || undefined, input.role || undefined);
            if (!active) return;
            if (!useDeep && !userPickedRef.current.format) setFormatId(rec.format_id);
            if (!userPickedRef.current.theme) setThemeId(rec.theme_id);
            setRecommendation(rec);
          } catch {
            /* recommendation is a nice-to-have */
          }
        }
      } catch (err: unknown) {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Could not load formats");
      }
    })();
    return () => {
      active = false;
    };
  }, [input, authed, loadTick]);

  useEffect(() => {
    if (!authed || formats.length === 0) return;
    let active = true;
    // Clear the previous full preview while the new one renders: stale HTML
    // must never sit labelled as the newly selected format/theme.
    const rid = requestAnimationFrame(() => { if (active) setFullHtml(""); });
    void (async () => {
      try {
        // Thumbnails for what's on screen only (4 by default, not 61) —
        // plus the selected format so the full preview never goes blank.
        // Cap the batch at 12: Browse-all must not fire dozens of renders
        // at once on a low-bandwidth connection; remaining tiles fill in
        // when selected (the selected id is always included above).
        // allSettled: one broken format/theme must not blank every tile.
        const ids = Array.from(new Set([...displayed.slice(0, 12).map((f) => f.id), formatId]));
        const results = await Promise.allSettled(
          ids.map(async (id) => {
            const key = `${id}:${themeId}`;
            const rendered = await api.render(displayResume, id, themeId);
            return [key, rendered.html] as const;
          }),
        );
        if (!active) return;
        const next: Record<string, string> = {};
        let failures = 0;
        for (const r of results) {
          if (r.status === "fulfilled") next[r.value[0]] = r.value[1];
          else failures += 1;
        }
        setThumbs((prev) => ({ ...prev, ...next }));
        const selectedKey = `${formatId}:${themeId}`;
        setFullHtml(next[selectedKey] ?? "");
        if (next[selectedKey]) setError(null);
        else if (failures > 0) setError("Some format previews failed to render. Change the theme or format to retry them.");
      } catch (err: unknown) {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Render failed");
      }
    })();
    return () => {
      active = false;
      cancelAnimationFrame(rid);
    };
  }, [displayResume, displayed, themeId, formatId, authed, renderTick]); // eslint-disable-line react-hooks/exhaustive-deps -- displayed already fans out to formats/filter/selection

  if (!authed) return <AuthGateFallback />;

  if (formats.length === 0 && !error) {
    return (
      <div className="space-y-4" aria-busy="true">
        <div className="card h-24 animate-pulse" />
        <div className="card h-96 animate-pulse" />
      </div>
    );
  }

  const activeTheme = themes.find((t) => t.id === themeId);

  return (
    <div className="space-y-6">
      <div className="no-print">
        <PageHeader
          eyebrow="The gallery"
          title="Choose a design"
          description={input?.company || input?.role ? `Recommended for ${[input?.company, input?.role].filter(Boolean).join(" · ")}. Start with one below. You can change it later without losing content.` : "Start with a recommended design. Every format below is a real render. You can change it later without losing content."}
          step="Step 2 of 5 · Design"
          accent="pine"
        />
        {recommendation ? (
          <ul className="mt-2 space-y-1">
            {recommendation.reasons.map((reason) => (
              <li key={reason} className="text-sm text-[var(--color-muted)]">
                <span style={{ color: "var(--color-pine-deep)" }}><Icon name="auto_awesome" /> </span>{reason}
              </li>
            ))}
          </ul>
        ) : null}
        {error ? (
          <div role="alert" className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border-2 border-[var(--color-ember)] bg-white px-4 py-3 text-sm text-[var(--color-ember-deep)]">
            <span>{error}</span>
            <button
              type="button"
              onClick={() => { setError(null); if (formats.length === 0) setLoadTick((t) => t + 1); else setRenderTick((t) => t + 1); }}
              className="btn-secondary min-h-[44px] shrink-0 px-4 py-2 text-xs"
            >
              Try again
            </button>
          </div>
        ) : null}
        {usingSample ? (
          <div role="status" className="card glass mt-3 flex flex-wrap items-center gap-3 p-4 text-sm">
            <p className="min-w-0 flex-1">
              <strong>Previewing with sample data.</strong>{" "}
              <span className="text-[var(--color-muted)]">Every format below is a real render. Add your details to see yourself in them.</span>
            </p>
            <Link href="/editor" className="btn-primary shrink-0 px-4 py-2 text-sm">Add my details</Link>
          </div>
        ) : null}

        <h2 className="mt-10 font-[family-name:var(--font-display)] text-base font-bold">
          {showAll
            ? <>Format <span className="text-sm font-normal text-[var(--color-muted)]">· {formats.length} total, {safeCount} ATS-safe</span></>
            : <>Start with these 4 <span className="text-sm font-normal text-[var(--color-muted)]">· picked for you{recommendation ? "" : ": score a resume for sharper picks"}</span></>}
        </h2>
        {!showAll && recommendation?.reasons?.[0] ? (
          <p className="mt-1 text-sm text-[var(--color-muted)]">
            <span style={{ color: "var(--color-pine-deep)" }}><Icon name="auto_awesome" /> </span>{recommendation.reasons[0]}
          </p>
        ) : null}
        {!showAll && !displayed.some((f) => f.id === formatId) ? (
          <p className="mt-2 text-sm text-[var(--color-muted)]" role="status">
            Currently using <strong>{formats.find((f) => f.id === formatId)?.name ?? formatId}</strong>. It lives in the full gallery.{" "}
            <button type="button" onClick={() => setShowAll(true)} className="font-semibold underline underline-offset-2">Browse all {formats.length}</button>
          </p>
        ) : null}
        {showAll ? (
        <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="Format filter">
          {(["all", "safe", "creative", "community"] as const).map((key) => (
            <button
              key={key}
              onClick={() => setFormatFilter(key)}
              aria-pressed={formatFilter === key}
              className="chip transition-colors"
              style={formatFilter === key ? { background: "var(--color-pine)", color: "#fff" } : { background: "var(--color-paper-deep)", color: "var(--color-ink)" }}
            >
              {key === "all" ? `All ${formats.length}` : key === "safe" ? `ATS-safe ${safeCount}` : key === "creative" ? `Creative ${formats.length - safeCount}` : `Community ${communityCount}`}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setShowAll(false)}
            className="chip border border-[var(--color-line)] bg-white text-xs font-semibold"
          >
            Back to recommended 4
          </button>
          <Magnet strength={10}>
            <Link href="/studio" className="chip inline-block border border-dashed border-[var(--color-line)] bg-white text-xs font-semibold underline-offset-2 hover:underline">
              <Icon name="add" /> Design your own in Studio
            </Link>
          </Magnet>
        </div>
        ) : (
        <div className="mt-2 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setShowAll(true)}
            className="btn-secondary px-4 py-2 text-sm"
          >
            Browse all {formats.length} formats
          </button>
          <Magnet strength={10}>
            <Link href="/studio" className="chip inline-block border border-dashed border-[var(--color-line)] bg-white text-xs font-semibold underline-offset-2 hover:underline">
              <Icon name="add" /> Design your own in Studio
            </Link>
          </Magnet>
        </div>
        )}
        <div className="no-print mt-3 grid gap-5 sm:grid-cols-3" role="radiogroup" aria-label="Resume format" tabIndex={-1} ref={formatGroupRef} onKeyDown={onFormatKeys}>
          {displayed.map((format, i) => {
            const selected = formatId === format.id;
            const thumb = thumbs[`${format.id}:${themeId}`];
            const entrance = reduceMotion
              ? {}
              : {
                  initial: { opacity: 0, y: 28 },
                  animate: { opacity: 1, y: 0 },
                  transition: { duration: 0.55, delay: Math.min(i * 0.05, 0.4), ease: [0.16, 1, 0.3, 1] as const },
                };
            return (
              <motion.div
                key={format.id}
                {...entrance}
                className="card glass format-card relative overflow-hidden p-0 text-left"
              >
                <button
                  role="radio"
                  aria-checked={selected}
                  tabIndex={formatTabIndex(format.id, formatId)}
                  onClick={() => { userPickedRef.current.format = true; setFormatId(format.id); }}
                  className="block w-full text-left"
                >
                <div className="relative mx-3 mt-3 h-56 overflow-hidden rounded-xl border border-[var(--color-line)] bg-white" aria-hidden="true" inert>
                  <div key={thumb ? "loaded" : "loading"} className="format-zoom h-full overflow-hidden anim-fade-in" style={{ paddingTop: "22px", boxSizing: "border-box" }}>
                    {thumb ? (
                      <div
                        className="pointer-events-none w-[800px] origin-top-left"
                        style={{ transform: "scale(0.42)", transformOrigin: "top left" }}
                        dangerouslySetInnerHTML={{ __html: thumb }}
                      />
                    ) : (
                      <div className="flex h-full flex-col items-center justify-center gap-2 bg-[var(--color-paper-deep)]" role="status" aria-label="Rendering format preview">
                        <div className="h-2.5 w-24 animate-pulse rounded-full bg-[var(--color-line)]" aria-hidden="true" />
                        <div className="h-2.5 w-16 animate-pulse rounded-full bg-[var(--color-line)]" aria-hidden="true" />
                      </div>
                    )}
                  </div>
                  {selected ? (
                    <span className="absolute top-2 right-2 rounded-full px-2.5 py-0.5 text-[11px] font-bold text-white" style={{ background: "var(--color-ink)" }}>
                      <Icon name="check" /> Selected
                    </span>
                  ) : null}
                </div>
                <div className="mt-3 border-t border-[var(--color-line)] p-4">
                  <p className="flex flex-wrap items-center gap-2 text-sm font-bold">{format.name}
                    <span className="rounded-full px-2 py-0.5 text-[10px] font-bold" style={format.ats_safe ? { background: "var(--color-pine)", color: "#fff" } : { background: "var(--color-marigold-deep)", color: "#fff" }}>
                      {format.ats_safe ? "ATS-safe" : "Creative"}
                    </span>
                    {format.community ? (
                      <span className="rounded-full px-2 py-0.5 text-[10px] font-bold" style={{ background: "var(--color-pine)", color: "#fff" }}>
                        Community{format.votes ? (<> · {format.votes}<Icon name="arrow_upward" /></>) : null}
                      </span>
                    ) : null}
                  </p>
                  <p className="text-xs font-semibold text-[var(--color-pine-deep)]">{format.best_for}</p>
                  {format.suggested_theme && themes.some((t) => t.id === format.suggested_theme) ? (
                    <p className="mt-0.5 text-[11px] font-semibold text-[var(--color-muted)]">
                      Pairs with {themes.find((t) => t.id === format.suggested_theme)?.name}
                    </p>
                  ) : null}
                  <p className="mt-1 text-xs leading-relaxed text-[var(--color-muted)]">{format.description}</p>
                </div>
                {selected ? (
                  reduceMotion ? (
                    <span
                      className="pointer-events-none absolute inset-0 rounded-[2rem]"
                      style={{ outline: "3px solid var(--color-ink)", outlineOffset: 0 }}
                    />
                  ) : (
                    <motion.span
                      layoutId="format-selected-ring"
                      className="pointer-events-none absolute inset-0 rounded-[2rem]"
                      style={{ outline: "3px solid var(--color-ink)", outlineOffset: 0 }}
                      transition={UI_SPRING}
                    />
                  )
                ) : null}
                </button>
                <div className="px-4 pb-3">
                  <Link href={`/preview?format=${encodeURIComponent(format.id)}&theme=${encodeURIComponent(themeId)}`} className="inline-flex min-h-[44px] items-center text-xs font-semibold text-[var(--color-pine-deep)] underline underline-offset-2">
                    Full-page preview <Icon name="arrow_forward" />
                  </Link>
                </div>
                {format.community ? (
                  <div className="px-4 pb-3">
                    {upvoted[format.id] ? (
                      <span className="text-xs font-semibold text-[var(--color-pine-deep)]"><Icon name="check" /> Upvoted. Thanks!</span>
                    ) : (
                      <button
                        disabled={Boolean(upvoteBusy[format.id])}
                        onClick={() => {
                          if (upvoteBusy[format.id]) return;
                          setUpvoteBusy((u) => ({ ...u, [format.id]: true }));
                          void api.upvoteFormat(format.id)
                            .then(() => {
                              setUpvoted((u) => ({ ...u, [format.id]: true }));
                              setFormats((prev) => prev.map((f) => (f.id === format.id ? { ...f, votes: (f.votes ?? 0) + 1 } : f)));
                            })
                            .catch(() => setError("That upvote could not be saved. Try again in a moment."))
                            .finally(() => setUpvoteBusy((u) => ({ ...u, [format.id]: false })));
                        }}
                        className="min-h-[44px] text-xs font-semibold text-[var(--color-pine-deep)] underline underline-offset-2 disabled:opacity-50"
                      >
                        <Icon name="arrow_upward" /> {upvoteBusy[format.id] ? "Upvoting…" : "Upvote this format"}
                      </button>
                    )}
                  </div>
                ) : null}
              </motion.div>
            );
          })}
          {displayed.length === 0 ? (
            <p className="rounded-xl border border-dashed border-[var(--color-line)] p-4 text-sm text-[var(--color-muted)] sm:col-span-3">
              No formats in this category yet.{" "}
              <button type="button" onClick={() => setFormatFilter("all")} className="min-h-[44px] font-semibold underline underline-offset-2">Show all formats</button>
            </p>
          ) : null}
        </div>

        <h2 className="mt-10 font-[family-name:var(--font-display)] text-base font-bold">Theme</h2>
        <div className="no-print mt-3 grid grid-cols-2 gap-4 sm:grid-cols-4" role="radiogroup" aria-label="Colour theme" tabIndex={-1} ref={themeGroupRef} onKeyDown={onThemeKeys}>
          {themes.map((theme) => {
            const selected = themeId === theme.id;
            return (
              <button
                key={theme.id}
                role="radio"
                aria-checked={selected}
                tabIndex={themeTabIndex(theme.id, themeId)}
                onClick={() => { userPickedRef.current.theme = true; setThemeId(theme.id); }}
                className="card relative flex items-center gap-3 p-3 text-left"
              >
                {selected ? (
                  reduceMotion ? (
                    <span
                      className="pointer-events-none absolute inset-0 rounded-[20px]"
                      style={{ outline: "3px solid var(--color-ink)", outlineOffset: 0 }}
                    />
                  ) : (
                    <motion.span
                      layoutId="theme-selected-ring"
                      className="pointer-events-none absolute inset-0 rounded-[20px]"
                      style={{ outline: "3px solid var(--color-ink)", outlineOffset: 0 }}
                      transition={UI_SPRING}
                    />
                  )
                ) : null}
                <span className="flex -space-x-1.5" aria-hidden="true">
                  <span className="h-7 w-7 rounded-full border-2 border-white" style={{ background: theme.primary }} />
                  <span className="h-7 w-7 rounded-full border-2 border-white" style={{ background: theme.accent }} />
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-sm font-bold">{theme.name}</span>
                  <span className="block truncate text-[11px] text-[var(--color-muted)]">{theme.best_for}</span>
                </span>
              </button>
            );
          })}
        </div>

        <div className="mt-5 flex flex-wrap gap-2">
          <Link
            href="/editor"
            onClick={() => {
              // Persist the gallery choice where the editor loads it
              // (hrbridge.editor_ui): continuing must never silently
              // discard the format/theme picked here.
              try {
                const raw = localStorage.getItem("hrbridge.editor_ui");
                const prefs = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
                localStorage.setItem("hrbridge.editor_ui", JSON.stringify({ ...prefs, formatId, themeId }));
              } catch {
                /* private mode: the editor falls back to its defaults */
              }
              if (resume && hasResumeContent(resume)) markMilestone("designed", resumeFingerprint(resume));
            }}
            className="btn-primary px-5 py-2.5 text-sm"
          >
            Continue to editor <Icon name="arrow_forward" />
          </Link>
          {usingSample ? (
            <a href="/upload" className="btn-secondary px-5 py-2.5 text-sm">
              Upload yours to export
            </a>
          ) : (
            <DownloadMenu
              resume={resume}
              formatId={formatId}
              themeId={themeId}
              jd={jd}
              onError={setError}
              onExported={() => {
                if (resume) markMilestone("designed", resumeFingerprint(resume));
              }}
            />
          )}
          {activeTheme ? <span className="self-center text-xs text-[var(--color-muted)]">Previewing in {activeTheme.name}</span> : null}
        </div>
      </div>

      <section aria-label="Full resume preview" className="card resume-sheet overflow-x-auto">
        <div className="no-print border-b border-[var(--color-line)] px-5 py-3 sm:px-8">
          <p className="text-xs font-bold tracking-widest text-[var(--color-muted)] uppercase">Live preview: {formats.find((f) => f.id === formatId)?.name}</p>
        </div>
        <div className="p-5 sm:p-10">
          {fullHtml ? (
            <div dangerouslySetInnerHTML={{ __html: fullHtml }} />
          ) : (
            <div className="h-96 animate-pulse rounded-xl bg-[var(--color-paper-deep)]" role="status" aria-busy="true" aria-label="Loading preview" />
          )}
        </div>
      </section>
    </div>
  );
}
