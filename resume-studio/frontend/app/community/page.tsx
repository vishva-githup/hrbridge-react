"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { motion, useReducedMotion } from "motion/react";
import { UI_SPRING } from "@/lib/motion";

import { api, blankResumeFromProfile, loadLocal, saveFormatChoice, saveLocal, type CommunityPost } from "@/lib/api";
import { hasResumeContent } from "@/lib/sample";
import { AuthGateFallback, useRequireAuth } from "@/components/RequireAuth";
import { BlurText } from "@/components/bits/BlurText";
import { Icon } from "@/components/Icon";
import { Magnet } from "@/components/bits/Magnet";
import { PageHeader } from "@/components/PageHeader";

const OUTCOMES = [
  { id: "", label: "Any outcome" },
  { id: "hired", label: "Got hired" },
  { id: "offer", label: "Got an offer" },
  { id: "interview", label: "Reached interviews" },
  { id: "screening", label: "Passed screening" },
];

/**
 * Community hiring stories: filterable reviews of what got real people
 * hired — company, role, the exact changes, the outcome. Contact details
 * never publish; authors appear by first name only.
 */
export default function CommunityPage() {
  const [company, setCompany] = useState("");
  const [role, setRole] = useState("");
  const [q, setQ] = useState("");
  const [outcome, setOutcome] = useState("");
  const [posts, setPosts] = useState<CommunityPost[]>([]);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [voting, setVoting] = useState<string | null>(null);
  const [voted, setVoted] = useState<Record<string, boolean>>({});
  const [deleting, setDeleting] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [applying, setApplying] = useState<string | null>(null);
  const router = useRouter();
  const authed = useRequireAuth();
  const reduceMotion = useReducedMotion();

  const load = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      const out = await api.community.list({
        company: company.trim() || undefined,
        role: role.trim() || undefined,
        q: q.trim() || undefined,
        outcome: outcome || undefined,
        limit: 50,
      });
      setPosts(out);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load stories");
    } finally {
      setBusy(false);
    }
  }, [company, role, q, outcome]);

  useEffect(() => {
    if (!authed) return;
    let active = true;
    void api.community
      .list({ limit: 50 })
      .then((out) => {
        if (active) setPosts(out);
      })
      .catch((err: unknown) => {
        if (active) setError(err instanceof Error ? err.message : "Could not load stories");
      })
      .finally(() => {
        if (active) setBusy(false);
      });
    return () => {
      active = false;
    };
  }, [authed]);

  const applyFormat = async (post: CommunityPost) => {
    if (!post.format_id) return;
    setApplying(post.id);
    // The story's format becomes the reader's format choice; their own
    // facts come from their career profile, never from the author's
    // redacted snapshot. Existing real drafts are never overwritten.
    saveFormatChoice(post.format_id);
    try {
      const current = loadLocal();
      if (!hasResumeContent(current.resume)) {
        const profile = await api.profile.get();
        const hasProfile = Boolean(
          profile && (profile.phone?.trim() || profile.location?.trim() || profile.summary?.trim() ||
            (profile.skills?.length ?? 0) > 0 || (profile.experience?.length ?? 0) > 0),
        );
        if (hasProfile && profile) {
          saveLocal(blankResumeFromProfile(profile), current.jd ?? "", current.company ?? "", current.role ?? "");
        }
      }
    } catch {
      /* profile is a nice-to-have — the builder still opens in the format */
    } finally {
      setApplying(null);
    }
    router.push(`/builder?format=${encodeURIComponent(post.format_id)}`);
  };

  const upvote = async (id: string) => {
    setVoting(id);
    try {
      const res = await api.community.upvote(id);
      setVoted((v) => ({ ...v, [id]: true }));
      if (!res.duplicate) {
        setPosts((current) => current.map((p) => (p.id === id ? { ...p, votes: p.votes + 1 } : p)));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upvote failed — sign in first?");
    } finally {
      setVoting(null);
    }
  };

  const removePost = async (post: CommunityPost) => {
    if (!window.confirm(`Delete your story about ${post.company || "this company"}? This can't be undone.`)) return;
    setDeleting(post.id);
    setError(null);
    try {
      await api.community.remove(post.id);
      setPosts((current) => current.filter((p) => p.id !== post.id));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete that story.");
    } finally {
      setDeleting(null);
    }
  };

  const loadMore = async () => {
    setBusy(true);
    setError(null);
    try {
      const out = await api.community.list({
        company: company.trim() || undefined,
        role: role.trim() || undefined,
        q: q.trim() || undefined,
        outcome: outcome || undefined,
        limit: 50,
        offset: posts.length,
      });
      setPosts((prev) => [...prev, ...out]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load more stories");
    } finally {
      setBusy(false);
    }
  };

  const clearFilters = async () => {
    setCompany("");
    setRole("");
    setQ("");
    setOutcome("");
    setBusy(true);
    setError(null);
    try {
      setPosts(await api.community.list({ limit: 50 }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load stories");
    } finally {
      setBusy(false);
    }
  };

  if (!authed) return <AuthGateFallback />;

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Peer proof · anonymized"
        title={<BlurText text="Hired here? Here's exactly what changed." />}
        description="Filter by the company and role you want. Every story lists the concrete changes that survived the screen — no names, no contact details, ever."
        accent="pine"
        actions={
          <Magnet strength={12}>
            <Link href="/community/share" className="btn-primary inline-flex shrink-0 items-center gap-2 px-5 py-2.5 text-sm">
              Share your story <Icon name="arrow_forward" />
            </Link>
          </Magnet>
        }
      />

      <section className="card grid gap-3 p-5 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1fr_auto]" aria-label="Filter stories">
        <label className="block text-xs font-semibold">
          Company
          <input
            value={company}
            onChange={(e) => setCompany(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") void load(); }}
            placeholder="Google, McKinsey…"
            enterKeyHint="search"
            className="field-input mt-1"
          />
        </label>
        <label className="block text-xs font-semibold">
          Role
          <input
            value={role}
            onChange={(e) => setRole(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") void load(); }}
            placeholder="Product Analyst…"
            enterKeyHint="search"
            className="field-input mt-1"
          />
        </label>
        <label className="block text-xs font-semibold">
          Keyword in the story
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") void load(); }}
            placeholder="sql, xyz bullets…"
            enterKeyHint="search"
            className="field-input mt-1"
          />
        </label>
        <div className="flex items-end gap-2">
          <label className="block flex-1 text-xs font-semibold">
            Outcome
            <select value={outcome} onChange={(e) => setOutcome(e.target.value)} className="field-input mt-1">
              {OUTCOMES.map((o) => (
                <option key={o.id} value={o.id}>{o.label}</option>
              ))}
            </select>
          </label>
          <button onClick={() => void load()} disabled={busy} className="btn-primary shrink-0 px-4 py-2 text-sm disabled:opacity-50">
            {busy ? "…" : "Filter"}
          </button>
        </div>
      </section>

      {error ? <p role="alert" className="text-sm text-[var(--color-ember-deep)]">{error}</p> : null}

      {busy && posts.length === 0 ? (
        <div className="space-y-4" aria-busy="true">
          <div className="card h-32 animate-pulse" />
          <div className="card h-32 animate-pulse" />
        </div>
      ) : posts.length === 0 ? (
        <div className="card space-y-3 p-6 text-center">
          <p className="font-semibold">No stories match — yet.</p>
          <p className="text-sm text-[var(--color-muted)]">
            Be the first to crack this screen. Share what you changed and help the next candidate.
          </p>
          <div className="flex flex-wrap justify-center gap-2">
            <Link href="/community/share" className="btn-primary inline-block px-5 py-2.5 text-sm">
              Share your story
            </Link>
            <button type="button" onClick={() => void clearFilters()} className="btn-secondary min-h-[44px] px-5 py-2.5 text-sm">
              Clear filters
            </button>
          </div>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {posts.map((post) => (
            <article key={post.id} className="card flex flex-col p-5">
              <p className="flex flex-wrap items-center gap-1.5 text-xs">
                <span className="chip font-bold" style={{ background: "var(--color-pine)", color: "#fff" }}>
                  {post.outcome_label || post.outcome}
                </span>
                {post.votes > 0 ? (
                  reduceMotion ? (
                    <span className="chip font-bold" style={{ background: "var(--color-rose)", color: "#fff" }}><Icon name="favorite" fill /> {post.votes}</span>
                  ) : (
                    <motion.span
                      key={post.votes}
                      className="chip font-bold"
                      style={{ background: "var(--color-rose)", color: "#fff" }}
                      initial={{ opacity: 0, scale: 0.9 }}
                      animate={{ opacity: 1, scale: 1 }}
                      transition={UI_SPRING}
                    >
                      <Icon name="favorite" fill /> {post.votes}
                    </motion.span>
                  )
                ) : null}
                <span className="ml-auto font-semibold text-[var(--color-muted)]">
                  {post.author_name}
                </span>
              </p>
              <h2 className="mt-2 font-bold">
                {post.role || "Peer story"}{post.company ? ` · ${post.company}` : ""}
              </h2>
              <p className="mt-1 line-clamp-3 text-[13px] leading-relaxed">{post.story}</p>
              <ul className="mt-3 space-y-1.5 text-[13px]">
                {post.changes.slice(0, 3).map((change, i) => (
                  <li key={`${change}-${i}`}><Icon name="auto_awesome" /> {change}</li>
                ))}
              </ul>
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  onClick={() => setExpanded(expanded === post.id ? null : post.id)}
                  aria-expanded={expanded === post.id}
                  className="btn-secondary px-3 py-1.5 text-xs"
                >
                  {expanded === post.id ? "Hide full story" : "Read full story"}
                </button>
                <button
                  onClick={() => void upvote(post.id)}
                  disabled={voting === post.id || voted[post.id]}
                  aria-pressed={Boolean(voted[post.id])}
                  className="btn-secondary px-3 py-1.5 text-xs disabled:opacity-50"
                >
                  {voting === post.id ? "…" : voted[post.id] ? <><Icon name="favorite" fill /> Already counted</> : <><Icon name="favorite" fill /> This helped</>}
                </button>
                {post.format_id ? (
                  <button
                    onClick={() => void applyFormat(post)}
                    disabled={applying === post.id}
                    className="btn-primary px-3 py-1.5 text-xs disabled:opacity-50"
                    title="Open the builder in this story's format, filled with your own career-profile details"
                  >
                    {applying === post.id ? "…" : <><Icon name="auto_awesome" /> Use this format</>}
                  </button>
                ) : null}
                {post.mine ? (
                  <button
                    onClick={() => void removePost(post)}
                    disabled={deleting === post.id}
                    className="btn-secondary px-3 py-1.5 text-xs text-[var(--color-ember-deep)] disabled:opacity-50"
                  >
                    {deleting === post.id ? "Deleting…" : "Delete my story"}
                  </button>
                ) : null}
              </div>
              {expanded === post.id ? (
                <div className="mt-3 space-y-2 rounded-xl bg-[var(--color-paper)] p-3 text-[13px]">
                  <p className="whitespace-pre-wrap">{post.story}</p>
                  {post.tips.length > 0 ? (
                    <div>
                      <p className="text-xs font-bold tracking-wide uppercase">Advice</p>
                      <ul className="mt-1 space-y-1">
                        {post.tips.map((tip, i) => (
                          <li key={`${tip}-${i}`}><Icon name="arrow_forward" /> {tip}</li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                  {post.changes.length > 3 ? (
                    <ul className="space-y-1">
                      {post.changes.slice(3).map((change, i) => (
                        <li key={`${change}-${i}`}><Icon name="auto_awesome" /> {change}</li>
                      ))}
                    </ul>
                  ) : null}
                  {post.resume?.skills?.length > 0 ? (
                    <p className="text-xs text-[var(--color-muted)]">
                      Skills in the hired snapshot: {post.resume.skills.slice(0, 12).join(", ")}
                    </p>
                  ) : null}
                </div>
              ) : null}
            </article>
          ))}
        </div>
      )}
      {posts.length >= 50 && posts.length % 50 === 0 ? (
        <div className="flex justify-center">
          <button type="button" onClick={() => void loadMore()} disabled={busy} className="btn-secondary min-h-[44px] px-5 py-2.5 text-sm disabled:opacity-50">
            {busy ? "Loading more…" : "Load more stories"}
          </button>
        </div>
      ) : null}
    </div>
  );
}
