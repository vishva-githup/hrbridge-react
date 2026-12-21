"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useReducedMotion } from "motion/react";

import { api, getToken, type FormatInfo } from "@/lib/api";
import { Reveal } from "@/components/Reveal";
import { BlurText } from "@/components/bits/BlurText";
import { Icon } from "@/components/Icon";
import { Magnet } from "@/components/bits/Magnet";
import { SpotlightCard } from "@/components/bits/SpotlightCard";
import { FormatSketch } from "@/components/FormatSketch";

/**
 * The front door: it converts, nothing else. One headline, one primary CTA,
 * live template proof, three steps, the checker explained, honest FAQ.
 * Signed-in visitors never see it — they go straight to their resumes.
 * Intake lives on /upload; the editor holds blank canvas. Nothing collects
 * anything here — every CTA routes into the gated app.
 */
export default function HomePage() {
  const router = useRouter();
  const [mounted, setMounted] = useState(false);
  const [authedView, setAuthedView] = useState(false);
  const [formats, setFormats] = useState<FormatInfo[]>([]);
  const [formatsReady, setFormatsReady] = useState(false);
  const [formatsFailed, setFormatsFailed] = useState(false);

  const loadFormats = () => {
    api.formats()
      .then((f) => { setFormats(f.formats); setFormatsFailed(false); })
      .catch(() => setFormatsFailed(true))
      .finally(() => setFormatsReady(true));
  };

  useEffect(() => {
    const id = requestAnimationFrame(() => {
      setAuthedView(Boolean(getToken()));
      setMounted(true);
    });
    loadFormats();
    return () => cancelAnimationFrame(id);
  }, []);

  // Signed-in visitors don't get marketing: this product starts at the
  // workspace (resumes + new/upload CTAs), so hand them straight over.
  // Signed-out visitors keep the full marketing page below.
  useEffect(() => {
    if (mounted && authedView) router.replace("/dashboard");
  }, [mounted, authedView, router]);

  if (mounted && authedView) {
    return (
      <div className="space-y-4" aria-busy="true" aria-label="Opening your resumes">
        <div className="card h-48 animate-pulse" />
      </div>
    );
  }
  // Marketing only from here down: signed-in visitors were redirected
  // above, so every branch below is the signed-out view.
  const showcase = formats.slice(0, 4);

  return (
    <div className="space-y-14 lg:space-y-20">
      {/* ——— Hero: one idea, one CTA ——— */}
      <div className="grid items-center gap-10 lg:grid-cols-2 lg:gap-6">
        <Reveal className="max-w-xl">
          <p className="eyebrow">HRBridge Resume Studio · ATS + AI copilot</p>
          <h1 className="mt-5 font-[family-name:var(--font-display)] text-5xl leading-[0.95] font-bold tracking-[-0.04em] text-balance sm:text-6xl lg:text-7xl">
            <BlurText text="Beat the filter." />
            <br />
            <span className="ember-underline">Win the room.</span>
          </h1>
          <p className="mt-5 max-w-md text-[15px] leading-relaxed text-pretty text-[var(--color-muted)]">
            Drop in a resume, paste the job post, and get a score that explains itself.
            Then AI-guided fixes and a board-ready format.
          </p>
          <p className="mt-3 text-[13px] font-semibold text-[var(--color-pine-deep)]">
            Built for campus placements, IT services, startups &amp; PSU panels.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Magnet>
              <Link
                href="/signup?next=/dashboard"
                className="group flex items-center gap-3 py-2 pr-2 pl-7 text-base btn-primary"
              >
                Score my resume for free
                <span className="btn-orb" aria-hidden="true"><Icon name="arrow_forward" /></span>
              </Link>
            </Magnet>
            <Link
              href="/editor"
              className="inline-flex min-h-[44px] items-center px-2 py-2 text-sm font-semibold text-[var(--color-muted)] underline underline-offset-4 hover:text-[var(--color-ink)]"
            >
              or start from a blank page
            </Link>
          </div>
          <p className="mt-3 text-xs text-[var(--color-muted)]">Free account · keep the resumes you explicitly save · takes ~2 min</p>
        </Reveal>

        {/* What the product outputs: score, gaps, format. */}
        <div className="relative mx-auto w-full max-w-md lg:max-w-none" aria-label="Example score output">
          <Reveal delay={120}>
            <SpotlightCard className="card glass p-6 sm:p-7">
              <p className="text-xs font-semibold tracking-[0.2em] text-[var(--color-muted)] uppercase">
                Your resume score
              </p>
              <p className="mt-2 font-[family-name:var(--font-display)] text-2xl font-semibold leading-snug">
                Score your first resume and the number lands here.
              </p>
              <p className="mt-2 text-xs leading-relaxed text-[var(--color-muted)]">
                Your real score, your missing keywords, your format. Nothing sampled, nothing borrowed.
              </p>
              <Link
                href="/signup?next=/dashboard"
                className="mt-4 inline-flex min-h-[44px] items-center text-sm font-semibold text-[var(--color-pine-deep)] underline underline-offset-4"
              >
                Score my resume for free <Icon name="arrow_forward" />
              </Link>
            </SpotlightCard>
          </Reveal>
          {(() => {
            const spotlight = formats[0]
              ? { label: "A format to start with", name: formats[0].name, note: formats[0].best_for }
              : null;
            if (!spotlight) return null;
            return (
          <Reveal delay={360}>
            <SpotlightCard className="card glass w-full p-5 md:ml-6 md:w-[78%] md:-mt-4">
              <p className="text-xs font-semibold tracking-[0.2em] text-[var(--color-muted)] uppercase">
                {spotlight.label}
              </p>
              <p className="mt-1.5 font-[family-name:var(--font-display)] text-lg font-semibold">
                {spotlight.name}
              </p>
              {spotlight.note ? (
              <p className="mt-1 text-xs text-[var(--color-muted)]">
                {spotlight.note}
              </p>
              ) : null}
            </SpotlightCard>
          </Reveal>
            );
          })()}
        </div>
      </div>

      {/* ——— Trust bar: product facts only, no invented metrics ——— */}
      <Reveal>
        <section aria-label="Why HRBridge" className="band-pine p-6 sm:p-8">
          <div className="grid gap-6 sm:grid-cols-3">
            <div>
              {formatsReady ? (
                <p className="font-[family-name:var(--font-display)] text-2xl font-bold">{formats.length > 0 ? `${formats.length} formats` : "Formats"}</p>
              ) : (
                <p className="h-8 w-32 animate-pulse rounded-lg bg-white/20" aria-label="Loading format count" />
              )}
              <p className="mt-1 text-sm leading-relaxed opacity-80">ATS-safe by default. What you see in the preview is what the parser reads.</p>
            </div>
            <div>
              <p className="font-[family-name:var(--font-display)] text-2xl font-bold">Score, then fix</p>
              <p className="mt-1 text-sm leading-relaxed opacity-80">One deterministic engine scores, explains, and re-checks every edit. No black-box number.</p>
            </div>
            <div>
              <p className="font-[family-name:var(--font-display)] text-2xl font-bold">Guidance, not ghostwriting</p>
              <p className="mt-1 text-sm leading-relaxed opacity-80">AI tells you what to change and why. Your facts stay yours. Nothing invented.</p>
            </div>
          </div>
        </section>
      </Reveal>

      {/* ——— Live template strip ——— */}
      {showcase.length > 0 ? (
        <section aria-label="Resume formats" className="band-full p-6 sm:p-10">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-[family-name:var(--font-display)] text-2xl font-bold tracking-tight sm:text-3xl">
              Formats that survive the screen
            </h2>
            <Link href="/signup?next=/builder" className="inline-flex min-h-[44px] items-center text-sm font-semibold text-[var(--color-pine-deep)] underline underline-offset-4">
              Open the gallery <Icon name="arrow_forward" />
            </Link>
          </div>
          <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {showcase.map((f) => (
              <Link
                key={f.id}
                href="/signup?next=/builder"
                className="card glass format-card block p-4"
              >
                <div className="overflow-hidden rounded-xl border-2 border-[var(--color-ink)]" aria-hidden="true">
                  <FormatSketch layout={f.layout} />
                </div>
                <p className="mt-3 flex flex-wrap items-center gap-2 text-sm font-bold">
                  {f.name}
                  <span
                    className="rounded-full px-2 py-0.5 text-xs font-bold"
                    style={f.ats_safe ? { background: "var(--color-pine)", color: "#fff" } : { background: "var(--color-marigold-deep)", color: "#fff" }}
                  >
                    {f.ats_safe ? "ATS-safe" : "Creative"}
                  </span>
                </p>
                <p className="mt-1 text-xs font-semibold text-[var(--color-pine-deep)]">{f.best_for}</p>
                <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-[var(--color-muted)]">{f.description}</p>
              </Link>
            ))}
          </div>
          <p className="mt-3 text-xs text-[var(--color-muted)]">
            Layout sketches. Create a free account to see your own resume rendered in every format.
          </p>
        </section>
      ) : !formatsReady ? (
        <section aria-label="Loading formats" className="band-full p-6 sm:p-10" aria-busy="true">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="card glass h-72 animate-pulse" />
            ))}
          </div>
        </section>
      ) : formatsFailed ? (
        <section aria-label="Formats unavailable" className="band-full p-6 sm:p-10">
          <p className="text-sm text-[var(--color-muted)]">Format previews are unavailable right now. Creating an account still works; the gallery loads inside.</p>
          <button type="button" onClick={() => { setFormatsReady(false); loadFormats(); }} className="btn-secondary mt-3 min-h-[44px] px-4 py-2 text-sm">Try again</button>
        </section>
      ) : null}

      {/* ——— Three steps ——— */}
      <section aria-label="How it works" className="band-tint p-6 sm:p-10">
        <p className="eyebrow">How it works</p>
        <h2 className="mt-3 font-[family-name:var(--font-display)] text-2xl font-bold tracking-tight sm:text-3xl">
          Three steps to a resume that survives the screen
        </h2>
        <ol className="mt-5 grid gap-4 md:grid-cols-3 md:gap-6">
          {[
            { n: "01", t: "Score your resume", d: "Drop in your PDF or paste text, add the job post. Our reader goes through it exactly the way an employer's screening software does.", href: "/dashboard", cta: "Score your resume" },
            { n: "02", t: "Fix your resume", d: "Every point explained: keywords, skills, sections, impact. AI guides each edit; you supply the facts.", href: "/dashboard", cta: "Fix your resume" },
            { n: "03", t: "Format your resume", d: "Pick an ATS-safe format, tune the theme, export a clean DOCX. Nothing a parser can misread.", href: "/builder", cta: "Format your resume" },
          ].map((s) => (
            <li key={s.n} className="card glass flex flex-col p-6">
              <p className="font-[family-name:var(--font-display)] text-sm font-bold text-[var(--color-ember)] tabular-nums">{s.n}</p>
              <h3 className="mt-2 font-[family-name:var(--font-display)] text-lg font-bold">{s.t}</h3>
              <p className="mt-1 text-[15px] leading-[1.6] text-[var(--color-muted)]">{s.d}</p>
              <Link href={`/signup?next=${s.href}`} className="mt-auto inline-flex min-h-[44px] items-center self-start pt-4 text-[13px] font-semibold text-[var(--color-pine-deep)] underline underline-offset-4">
                {s.cta} <Icon name="arrow_forward" />
              </Link>
            </li>
          ))}
        </ol>
      </section>

      {/* ——— Checker, explained ——— */}
      <Reveal>
        <section aria-label="The ATS checker" className="card p-6 sm:p-10">
          <div className="flex flex-wrap items-end gap-6">
            <div className="min-w-0 flex-1">
              <p className="eyebrow">The checker</p>
              <h2 className="mt-3 font-[family-name:var(--font-display)] text-2xl font-bold tracking-tight sm:text-3xl">
                Know exactly where you stand
              </h2>
              <p className="mt-2 max-w-2xl text-[15px] leading-[1.6] text-pretty text-[var(--color-muted)]">
                Keyword overlap, skills, sections, titles, impact, length, each dimension scored and explained,
                plus the missing list ranked by cheapest points first. Re-score after every edit and watch it move.
              </p>
            </div>
            <Magnet>
              <Link href="/signup?next=/dashboard" className="group flex items-center gap-3 py-2 pr-2 pl-6 text-sm btn-primary">
                Check my resume
                <span className="btn-orb" aria-hidden="true"><Icon name="arrow_forward" /></span>
              </Link>
            </Magnet>
          </div>
        </section>
      </Reveal>

      {/* ——— Honest FAQ ——— */}
      <section aria-label="Questions" className="band-full p-6 sm:p-10">
        <h2 className="font-[family-name:var(--font-display)] text-2xl font-bold tracking-tight sm:text-3xl">
          Questions, answered straight
        </h2>
        <div className="mt-5 grid gap-4 md:grid-cols-2">
          {[
            { q: "Do I need an account?", a: "Yes. One free account holds the resumes you choose to save, one tailored copy per job, reopenable any time. The app (not just the landing) requires sign-in." },
            { q: "Will the AI write my resume for me?", a: "No. It tells you what to change and why: wording guidance, stronger verbs, missing proof. Every fact stays yours; it never invents employers, dates, or metrics." },
            { q: "Are the formats really ATS-safe?", a: "The ATS-safe set is single-column, standard headings, real text layer, the same structures parsers read. Creative formats are labeled as such so you choose knowingly." },
            { q: "What happens to my data?", a: "Your resumes stay in your account; community stories are anonymized and contact details are stripped server-side. Export any time, delete any time." },
          ].map((item) => (
            <details key={item.q} className="card glass group p-5">
              <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between gap-3 text-sm font-bold [&::marker]:hidden [&::-webkit-details-marker]:hidden">
                <span>{item.q}</span>
                <span aria-hidden="true" className="grid h-8 w-8 shrink-0 place-items-center rounded-full border-2 border-[var(--color-ink)] transition-transform duration-200 group-open:rotate-45">
                  <Icon name="add" />
                </span>
              </summary>
              <div className="acc-body">
                <div>
                  <p className="pt-2 text-[15px] leading-[1.6] text-pretty text-[var(--color-muted)]">{item.a}</p>
                </div>
              </div>
            </details>
          ))}
        </div>
      </section>

      {/* ——— Final CTA ——— */}
      <Reveal>
        <section className="band-cta p-8 text-center sm:p-12" aria-label="Get started">
          <h2 className="mx-auto max-w-xl font-[family-name:var(--font-display)] text-3xl font-bold tracking-tight text-balance sm:text-4xl">
            Your next job post is the test. Bring a resume that passes it.
          </h2>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <Link href="/signup?next=/dashboard" className="btn-primary px-7 py-3 text-sm">
              Score my resume for free
            </Link>
            <Link href="/signup?next=/builder" className="px-4 py-3 text-sm font-semibold underline underline-offset-4 opacity-90 hover:opacity-100">
              Browse formats first
            </Link>
          </div>
        </section>
      </Reveal>
    </div>
  );
}
