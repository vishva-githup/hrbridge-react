"use client";

import { useEffect, useState } from "react";

import { AdminTabs } from "@/components/AdminTabs";
import { PageHeader } from "@/components/PageHeader";
import { api, type AdminJobPost, type User } from "@/lib/api";

const BLANK = { title: "", company: "", field: "tech", description: "", must_skills: "", nice_skills: "", title_words: "", min_years: 0, active: true };

function lines(text: string): string[] {
  return text.split("\n").map((s) => s.trim()).filter(Boolean);
}

export default function AdminJobsPage() {
  const [me, setMe] = useState<User | null>(null);
  const [posts, setPosts] = useState<AdminJobPost[]>([]);
  const [form, setForm] = useState(BLANK);
  const [editing, setEditing] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [loadedOnce, setLoadedOnce] = useState(false);

  const refresh = async () => {
    const out = await api.admin.jobPosts();
    setPosts(out.posts);
    setLoadedOnce(true);
  };

  useEffect(() => {
    let active = true;
    void api.auth.me()
      .then((u) => {
        if (!active) return;
        setMe(u);
        if (!u.is_admin) {
          setError("Admins only.");
          return;
        }
        return refresh().catch((err: unknown) => active && setError(err instanceof Error ? err.message : "Load failed"));
      })
      .catch((err: unknown) => active && setError(err instanceof Error ? err.message : "Load failed"));
    return () => {
      active = false;
    };
  }, []);

  const submit = async () => {
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const body = {
        title: form.title,
        company: form.company,
        field: form.field,
        description: form.description,
        must_skills: lines(form.must_skills),
        nice_skills: lines(form.nice_skills),
        title_words: lines(form.title_words),
        min_years: Number(form.min_years) || 0,
        active: form.active,
      };
      if (editing) {
        await api.admin.updateJobPost(editing, body);
      } else {
        await api.admin.createJobPost(body);
      }
      setForm(BLANK);
      setEditing(null);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Save failed");
    } finally {
      setSubmitting(false);
    }
  };

  const startEdit = (p: AdminJobPost) => {
    setEditing(p.id);
    setForm({
      title: p.title, company: p.company, field: p.field, description: p.description,
      must_skills: p.must_skills.join("\n"), nice_skills: p.nice_skills.join("\n"),
      title_words: p.title_words.join("\n"), min_years: p.min_years, active: p.active,
    });
    document.getElementById("job-form")?.scrollIntoView({ block: "start" });
  };

  const remove = async (id: string) => {
    const post = posts.find((p) => p.id === id);
    if (!window.confirm(`Delete the job post "${post?.title || "this post"}"? It stops ranking in Jobs matches immediately.`)) return;
    setDeletingId(id);
    setError(null);
    try {
      await api.admin.deleteJobPost(id);
      // Deleting the post open in the form must clear the stale edit target.
      if (editing === id) {
        setEditing(null);
        setForm(BLANK);
      }
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Delete failed");
    } finally {
      setDeletingId(null);
    }
  };

  if (error && !me) {
    return (
      <div className="mx-auto max-w-xl space-y-5">
        <AdminTabs />
        <div className="card p-6 text-center" role="alert"><p className="font-bold">🔒 {error}</p></div>
      </div>
    );
  }
  if (me && !me.is_admin) {
    return (
      <div className="mx-auto max-w-xl space-y-5">
        <AdminTabs />
        <div className="card p-6 text-center" role="alert"><p className="font-bold">🔒 Admins only.</p></div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Admin portal"
        title={`Job board · ${posts.length}`}
        description="Active posts rank inside every user's Jobs match, beside the built-in catalog and their pasted posts."
        accent="ink"
      />
      <AdminTabs />
      {error ? <p role="alert" className="text-sm text-[var(--color-ember-deep)]">{error}</p> : null}
      <section id="job-form" className="card grid gap-3 p-5 sm:grid-cols-2" aria-label={editing ? "Edit job post" : "New job post"}>
        <label className="block">
          <span className="text-xs font-semibold text-[var(--color-muted)]">Title *</span>
          <input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Senior Product Analyst" className="field-input mt-1" />
        </label>
        <label className="block">
          <span className="text-xs font-semibold text-[var(--color-muted)]">Company</span>
          <input value={form.company} onChange={(e) => setForm({ ...form, company: e.target.value })} placeholder="Google" className="field-input mt-1" />
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="text-xs font-semibold text-[var(--color-muted)]">Field</span>
            <input value={form.field} onChange={(e) => setForm({ ...form, field: e.target.value })} placeholder="tech" className="field-input mt-1" />
          </label>
          <label className="block">
            <span className="text-xs font-semibold text-[var(--color-muted)]">Min years</span>
            <input value={form.min_years} type="number" min={0} max={30} onChange={(e) => setForm({ ...form, min_years: Number(e.target.value) })} className="field-input mt-1" />
          </label>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} />
          Active (ranks in Jobs match)
        </label>
        <label className="block sm:col-span-2">
          <span className="text-xs font-semibold text-[var(--color-muted)]">Job description (what the matcher reads)</span>
          <textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} rows={4} placeholder="Must have: SQL, Python…" className="field-input mt-1" />
        </label>
        <label className="block">
          <span className="text-xs font-semibold text-[var(--color-muted)]">Must skills (one per line)</span>
          <textarea value={form.must_skills} onChange={(e) => setForm({ ...form, must_skills: e.target.value })} rows={3} className="field-input mt-1" />
        </label>
        <label className="block">
          <span className="text-xs font-semibold text-[var(--color-muted)]">Nice skills (one per line)</span>
          <textarea value={form.nice_skills} onChange={(e) => setForm({ ...form, nice_skills: e.target.value })} rows={3} className="field-input mt-1" />
        </label>
        <label className="block sm:col-span-2">
          <span className="text-xs font-semibold text-[var(--color-muted)]">Title words (one per line)</span>
          <textarea value={form.title_words} onChange={(e) => setForm({ ...form, title_words: e.target.value })} rows={2} className="field-input mt-1" />
        </label>
        <div className="flex gap-2 sm:col-span-2">
          <button onClick={() => void submit()} disabled={!form.title.trim() || submitting} className="btn-primary px-5 py-2 text-sm disabled:opacity-50">
            {submitting ? "Saving…" : editing ? "Save changes" : "Add post"}
          </button>
          {editing ? (
            <button onClick={() => { setEditing(null); setForm(BLANK); }} className="btn-secondary px-4 py-2 text-sm">Cancel</button>
          ) : null}
        </div>
      </section>
      {!loadedOnce ? (
        <div className="grid gap-4 md:grid-cols-2" aria-busy="true" aria-label="Loading job posts">
          <div className="card h-32 animate-pulse" />
          <div className="card h-32 animate-pulse" />
        </div>
      ) : null}
      <div className="grid gap-4 md:grid-cols-2">
        {posts.map((p) => (
          <article key={p.id} className="card flex flex-col p-5">
            <p className="flex flex-wrap items-center gap-1.5 text-xs">
              <span className="chip font-bold" style={p.active ? { background: "var(--color-pine)", color: "#fff" } : { background: "#fff", color: "var(--color-muted)" }}>
                {p.active ? "active" : "hidden"}
              </span>
              <span className="text-[var(--color-muted)]">{p.field} · {p.min_years}+ yrs</span>
            </p>
            <h2 className="mt-1 font-bold">{p.title}{p.company ? ` · ${p.company}` : ""}</h2>
            <p className="mt-1 line-clamp-2 text-[13px] text-[var(--color-muted)]">{p.description}</p>
            <div className="mt-3 flex gap-2">
              <button onClick={() => startEdit(p)} disabled={deletingId === p.id} className="btn-secondary px-3 py-1.5 text-xs disabled:opacity-50">Edit</button>
              <button onClick={() => void remove(p.id)} disabled={deletingId === p.id} className="btn-secondary px-3 py-1.5 text-xs text-[var(--color-ember-deep)] disabled:opacity-50">{deletingId === p.id ? "Deleting…" : "Delete"}</button>
            </div>
          </article>
        ))}
      </div>
      {loadedOnce && posts.length === 0 ? <p className="text-sm text-[var(--color-muted)]">No posts yet. Add the roles you are hiring for.</p> : null}
    </div>
  );
}
