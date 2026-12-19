"use client";

import Link from "next/link";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { UI_SPRING } from "@/lib/motion";
import { useEffect, useRef, useState } from "react";

import { useRouter } from "next/navigation";

import {
  api,
  blankResume,
  listTracker,
  loadLocal,
  newLocalId,
  saveLocal,
  saveTracker,
  todayIso,
  TRACKER_STAGES,
  type FormatInfo,
  type TrackerItem,
  type TrackerStage,
} from "@/lib/api";
import { AuthGateFallback, useRequireAuth } from "@/components/RequireAuth";
import { Icon } from "@/components/Icon";
import { PageHeader } from "@/components/PageHeader";

function freshItem(company: string, role: string, coverage: number | null, jd: string, formatId = ""): TrackerItem {
  return {
    id: newLocalId(),
    company,
    role,
    stage: "applied",
    applied_at: todayIso(),
    notes: "",
    coverage,
    job_description: jd,
    formatId: formatId || undefined,
  };
}

/**
 * Application tracker: every application as a card on a stage board.
 * Cards, notes and JDs live in this browser; moving a card to interview,
 * offer or rejection also logs the outcome server-side, which feeds the
 * win-rate model per format.
 */
export default function TrackerPage() {
  const [items, setItems] = useState<TrackerItem[]>(() =>
    typeof window === "undefined" ? [] : listTracker(),
  );
  const [company, setCompany] = useState(() => (typeof window === "undefined" ? "" : (loadLocal().company ?? "")));
  const [role, setRole] = useState(() => (typeof window === "undefined" ? "" : (loadLocal().role ?? "")));
  const [formatId, setFormatId] = useState("");
  const [openNote, setOpenNote] = useState<string | null>(null);
  const router = useRouter();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState({ company: "", role: "", applied_at: "", formatId: "", coverage: "", job_description: "" });
  // The open note editor takes focus so the keyboard can type straight in.
  const noteRef = useRef<HTMLTextAreaElement | null>(null);
  const reduceMotion = useReducedMotion();
  // House spring lives in lib/motion so every surface settles the same way.
  const [mounted, setMounted] = useState(false);
  const [formats, setFormats] = useState<FormatInfo[]>([]);
  const [formatsFailed, setFormatsFailed] = useState(false);
  const [outcomeError, setOutcomeError] = useState<string | null>(null);
  const [winsError, setWinsError] = useState<string | null>(null);
  const authed = useRequireAuth();

  // LocalStorage-backed lists differ between server and client —
  // first paint is a skeleton on both sides, then the real board.
  useEffect(() => {
    const id = requestAnimationFrame(() => setMounted(true));
    return () => cancelAnimationFrame(id);
  }, []);
  const [wins, setWins] = useState<{ by_kind: Record<string, number>; win_rate_by_format: Record<string, number> } | null>(null);

  const refreshWins = () => {
    void api.outcomes.summary()
      .then((s) => { setWins({ by_kind: s.by_kind, win_rate_by_format: s.win_rate_by_format }); setWinsError(null); })
      .catch(() => setWinsError("Win rates could not be loaded."));
  };

  useEffect(() => {
    if (!authed) return;
    refreshWins();
    api.formats().then((f) => setFormats(f.formats)).catch(() => setFormatsFailed(true));
  }, [authed]);

  const persist = (next: TrackerItem[]) => {
    setItems(next);
    saveTracker(next);
  };

  const add = () => {
    if (!company.trim() && !role.trim()) return;
    const local = loadLocal();
    // Only attach the saved JD when it belongs to this application (same
    // company or role as the working copy's target). Attaching it blindly
    // permanently filed the wrong job post on unrelated cards.
    const sameTarget =
      (company.trim() !== "" && (local.company ?? "").trim().toLowerCase() === company.trim().toLowerCase()) ||
      (role.trim() !== "" && (local.role ?? "").trim().toLowerCase() === role.trim().toLowerCase());
    persist([freshItem(company.trim(), role.trim(), null, sameTarget ? (local.jd ?? "") : "", formatId.trim()), ...items]);
    setCompany("");
    setRole("");
    setFormatId("");
  };

  const move = (id: string, stage: TrackerStage) => {
    const item = items.find((i) => i.id === id);
    const next = items.map((i) =>
      i.id === id ? { ...i, stage, outcomeLogged: i.outcomeLogged } : i,
    );
    persist(next);
    // Outcome learning: terminal moves feed the server-side win model
    // (deduped per stage so dragging back and forth counts once). The card
    // is marked logged only AFTER the server confirms; a failed call stays
    // unlogged so moving the card away and back retries instead of
    // permanently undercounting wins.
    if (item && ["screening", "interview", "offer", "rejected"].includes(stage) && item.outcomeLogged !== stage) {
      setOutcomeError(null);
      void api.outcomes
        .log({ kind: stage, company: item.company, role: item.role, format_id: item.formatId ?? "", application_id: item.id })
        .then(() => {
          setItems((prev) => {
            const updated = prev.map((i) => (i.id === id ? { ...i, outcomeLogged: stage } : i));
            saveTracker(updated);
            return updated;
          });
          refreshWins();
        })
        .catch(() => setOutcomeError(`Couldn't record the ${stage} outcome yet. Move the card to another stage and back to retry.`));
    }
  };

  const saveNote = (id: string, notes: string) =>
    persist(items.map((item) => (item.id === id ? { ...item, notes } : item)));

  const startEdit = (card: TrackerItem) => {
    setEditingId(card.id);
    setOpenNote(null);
    setEditDraft({
      company: card.company ?? "",
      role: card.role ?? "",
      applied_at: card.applied_at ?? "",
      formatId: card.formatId ?? "",
      coverage: card.coverage === null || card.coverage === undefined ? "" : String(card.coverage),
      job_description: card.job_description ?? "",
    });
  };

  const saveEdit = (id: string) => {
    const coverageRaw = editDraft.coverage.trim();
    const coverage = coverageRaw === "" ? null : Math.max(0, Math.min(100, Number(coverageRaw) || 0));
    persist(items.map((item) => item.id === id ? {
      ...item,
      company: editDraft.company.trim(),
      role: editDraft.role.trim(),
      applied_at: editDraft.applied_at.trim() || item.applied_at,
      formatId: editDraft.formatId.trim() || undefined,
      coverage,
      job_description: editDraft.job_description,
    } : item));
    setEditingId(null);
  };

  // Hand this card's target + JD to Jobs/Interview as the working target so
  // the next page scores/prepares against THIS application, not leftovers.
  const handoff = (card: TrackerItem, target: "jobs" | "interview") => {
    const local = loadLocal();
    saveLocal(local.resume ?? blankResume(), card.job_description ?? "", card.company ?? "", card.role ?? "");
    router.push(`/${target}`);
  };

  const remove = (id: string) => {
    const item = items.find((i) => i.id === id);
    if (!window.confirm(`Remove the application at ${item?.company || "this company"}? Its notes and saved job post go with it.`)) return;
    persist(items.filter((item) => item.id !== id));
  };

  if (!mounted || !authed) {
    return (
      <div className="space-y-4" aria-busy="true" aria-label="Loading tracker">
        <div className="card h-32 animate-pulse" />
        <div className="card h-64 animate-pulse" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Your pipeline"
        title="Application tracker"
        description="Every application on a stage board. Cards keep the company, role, date, notes, and the JD, so follow-ups and interview prep start from facts, not memory."
        accent="pine"
      />

      <section className="card glass px-4 py-3" aria-label="What wins">
        <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
          <h2 className="text-sm font-bold">What wins</h2>
          {wins ? (
            <p className="flex flex-wrap items-center gap-1.5 text-xs tabular-nums">
              {Object.entries(wins.by_kind).map(([k, v]) => (
                <span key={k} className="chip font-bold" style={{ background: "var(--color-pine)", color: "#fff" }}>{k} ×{v}</span>
              ))}
              {Object.entries(wins.win_rate_by_format).map(([f, r]) => (
                <span key={f} className="chip font-bold" style={{ background: "var(--color-ember)", color: "#fff" }}>{f || "overall"} {Math.round(r * 100)}%</span>
              ))}
              {Object.keys(wins.by_kind).length === 0 ? <span className="text-[var(--color-muted)]">No outcomes logged yet.</span> : null}
            </p>
          ) : (
            <p className="text-xs text-[var(--color-muted)]">Move cards across stages. Interviews and offers feed the win model per format.</p>
          )}
          <button onClick={refreshWins} className="ml-auto min-h-[44px] text-xs font-semibold text-[var(--color-muted)] underline underline-offset-2 hover:text-[var(--color-ink)]">Refresh</button>
        </div>
        {winsError ? <p role="alert" className="mt-1 text-xs text-[var(--color-ember-deep)]">{winsError} Use Refresh to try again.</p> : null}
        {outcomeError ? <p role="alert" className="mt-1 text-xs text-[var(--color-ember-deep)]">{outcomeError}</p> : null}
      </section>

      <section className="card glass p-4" aria-label="Log an application">
        <form onSubmit={(e) => { e.preventDefault(); add(); }}>
        <div className="flex flex-wrap items-end gap-2">
          <label className="min-w-40 flex-1">
            <span className="text-xs font-semibold text-[var(--color-muted)]">Company</span>
            <input value={company} onChange={(e) => setCompany(e.target.value)} placeholder="PayQ" autoComplete="organization" className="field-input mt-1" />
          </label>
          <label className="min-w-40 flex-1">
            <span className="text-xs font-semibold text-[var(--color-muted)]">Role</span>
            <input value={role} onChange={(e) => setRole(e.target.value)} placeholder="Product Analyst" autoComplete="off" className="field-input mt-1" />
          </label>
          <label className="min-w-32 flex-1">
            <span className="text-xs font-semibold text-[var(--color-muted)]">Format used <span className="font-normal">(optional)</span>{formatsFailed ? " · list unavailable" : ""}</span>
            <select value={formatId} onChange={(e) => setFormatId(e.target.value)} className="field-input mt-1">
              <option value="">No specific format</option>
              {formats.map((f) => (
                <option key={f.id} value={f.id}>{f.name}{f.ats_safe ? " · ATS-safe" : ""}</option>
              ))}
            </select>
          </label>
          <button type="submit" disabled={!company.trim() && !role.trim()} className="btn-primary flex items-center gap-2 px-5 py-2.5 text-sm disabled:opacity-50">
            <Icon name="add" /> Log application
          </button>
          <Link
            href="/jobs"
            onClick={() => {
              const local = loadLocal();
              saveLocal(local.resume ?? blankResume(), local.jd ?? "", company.trim(), role.trim());
            }}
            className="btn-secondary flex items-center gap-2 px-5 py-2.5 text-sm"
          >
            Score it in Jobs <Icon name="arrow_forward" />
          </Link>
        </div>
        </form>
      </section>

      {items.length === 0 ? (
        <div className="card glass p-6 text-sm text-[var(--color-muted)]">
          No applications logged yet. Log your first one above. Moving it across stages is the whole workflow.
        </div>
      ) : (
        <div className="flex snap-x gap-4 overflow-x-auto pb-2 md:grid md:grid-cols-3 md:overflow-visible xl:grid-cols-5" role="list" aria-label="Application stages">
          {TRACKER_STAGES.map((stage) => {
            const cards = items.filter((item) => item.stage === stage.key);
            return (
              <section key={stage.key} aria-label={stage.label} className="card glass min-h-40 w-64 shrink-0 snap-start p-3 md:w-auto" role="listitem">
                <div className="mb-2 flex items-baseline justify-between rounded-xl bg-[var(--color-pine)] px-3 py-2 text-white">
                  <h2 className="font-[family-name:var(--font-display)] text-sm font-bold text-[var(--color-pine-deep)]">{stage.label}</h2>
                  <span className="rounded-full bg-white/70 px-2 py-0.5 text-xs font-semibold tabular-nums text-[var(--color-pine-deep)]">{cards.length}</span>
                </div>
                {cards.length === 0 ? (
                  <p className="mt-2 rounded-xl border border-dashed border-[var(--color-line)] px-3 py-6 text-center text-xs text-[var(--color-muted)]">
                    Nothing here yet
                  </p>
                ) : (
                <ul className="mt-2 space-y-2">
                  <AnimatePresence initial={false}>
                  {cards.map((card) => (
                    <motion.li
                      key={card.id}
                      layout
                      layoutId={card.id}
                      initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 8 }}
                      transition={reduceMotion ? { duration: 0.15 } : UI_SPRING}
                      className="rounded-xl border border-[var(--color-line)] bg-white p-3 text-sm"
                    >
                      {editingId === card.id ? (
                        <div className="space-y-2">
                          <label className="block text-xs font-semibold text-[var(--color-muted)]">
                            Company
                            <input value={editDraft.company} onChange={(e) => setEditDraft({ ...editDraft, company: e.target.value })} className="field-input mt-0.5 py-1 text-xs" aria-label="Company" />
                          </label>
                          <label className="block text-xs font-semibold text-[var(--color-muted)]">
                            Role
                            <input value={editDraft.role} onChange={(e) => setEditDraft({ ...editDraft, role: e.target.value })} className="field-input mt-0.5 py-1 text-xs" aria-label="Role" />
                          </label>
                          <label className="block text-xs font-semibold text-[var(--color-muted)]">
                            Applied date
                            <input type="date" value={editDraft.applied_at} onChange={(e) => setEditDraft({ ...editDraft, applied_at: e.target.value })} className="field-input mt-0.5 py-1 text-xs" aria-label="Applied date" />
                          </label>
                          <label className="block text-xs font-semibold text-[var(--color-muted)]">
                            Format used
                            <select value={editDraft.formatId} onChange={(e) => setEditDraft({ ...editDraft, formatId: e.target.value })} className="field-input mt-0.5 py-1 text-xs" aria-label="Format used">
                              <option value="">No specific format</option>
                              {formats.map((f) => (
                                <option key={f.id} value={f.id}>{f.name}{f.ats_safe ? " · ATS-safe" : ""}</option>
                              ))}
                            </select>
                          </label>
                          <label className="block text-xs font-semibold text-[var(--color-muted)]">
                            Fit at apply % (optional)
                            <input type="number" min={0} max={100} value={editDraft.coverage} onChange={(e) => setEditDraft({ ...editDraft, coverage: e.target.value })} className="field-input mt-0.5 py-1 text-xs" aria-label="Fit at apply percent" />
                          </label>
                          <label className="block text-xs font-semibold text-[var(--color-muted)]">
                            Job post
                            <textarea value={editDraft.job_description} onChange={(e) => setEditDraft({ ...editDraft, job_description: e.target.value })} rows={3} className="field-input mt-0.5 py-1 text-xs" aria-label="Job post" placeholder="Paste the job post for this application…" />
                          </label>
                          <div className="flex gap-2">
                            <button type="button" onClick={() => saveEdit(card.id)} className="btn-primary min-h-[44px] px-3 py-1 text-xs">Save changes</button>
                            <button type="button" onClick={() => setEditingId(null)} className="btn-secondary min-h-[44px] px-3 py-1 text-xs">Cancel</button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <p className="truncate font-bold">{card.company || "Untitled company"}</p>
                          {card.role ? <p className="truncate text-xs text-[var(--color-muted)]">{card.role} · {card.applied_at}</p> : <p className="text-xs tabular-nums text-[var(--color-muted)]">{card.applied_at}</p>}
                          {card.coverage !== null && card.coverage !== undefined ? (
                            <p className="chip mt-1.5 inline-block font-bold tabular-nums" style={{ background: "var(--color-pine)", color: "#fff" }}>
                              {card.coverage}% fit at apply
                            </p>
                          ) : null}
                          {card.job_description?.trim() ? (
                            <p className="chip mt-1.5 inline-block border border-[var(--color-line)] bg-white text-[11px] font-bold">JD saved</p>
                          ) : null}
                          <div className="mt-1.5 flex flex-wrap gap-2">
                            <button type="button" onClick={() => startEdit(card)} className="min-h-[44px] text-xs font-semibold text-[var(--color-pine-deep)] underline underline-offset-2">Edit card</button>
                            {card.job_description?.trim() ? (
                              <>
                                <button type="button" onClick={() => handoff(card, "jobs")} className="min-h-[44px] text-xs font-semibold text-[var(--color-pine-deep)] underline underline-offset-2">Score in Jobs</button>
                                <button type="button" onClick={() => handoff(card, "interview")} className="min-h-[44px] text-xs font-semibold text-[var(--color-pine-deep)] underline underline-offset-2">Prepare in Interview</button>
                              </>
                            ) : null}
                          </div>
                        </>
                      )}
                      {openNote === card.id ? (
                        <div className="mt-2">
                          <textarea
                            ref={(node) => {
                              if (node && node !== noteRef.current) {
                                noteRef.current = node;
                                node.focus();
                              }
                            }}
                            aria-label={`Note for application at ${card.company || "untitled company"}`}
                            defaultValue={card.notes}
                            onKeyDown={(e) => { if (e.key === "Escape") { e.preventDefault(); setOpenNote(null); } }}
                            rows={3}
                            placeholder="Next step, contact, follow-up date…"
                            className="field-input"
                          />
                          <div className="mt-1.5 flex gap-2">
                            <button
                              type="button"
                              onClick={() => { saveNote(card.id, noteRef.current?.value ?? card.notes); setOpenNote(null); }}
                              className="btn-primary min-h-[44px] px-3 py-1 text-xs"
                            >
                              Save note
                            </button>
                            <button type="button" onClick={() => setOpenNote(null)} className="btn-secondary min-h-[44px] px-3 py-1 text-xs">Cancel</button>
                          </div>
                        </div>
                      ) : (
                        <button onClick={() => setOpenNote(card.id)} className="mt-1.5 block w-full truncate text-left text-xs text-[var(--color-muted)] underline-offset-2 hover:underline">
                          {card.notes || "+ Add a note"}
                        </button>
                      )}
                      <div className="mt-2 flex items-center gap-1.5">
                        <label className="min-w-0 flex-1 text-[11px] font-semibold text-[var(--color-muted)]">
                          Move to
                          <select
                            value={card.stage}
                            onChange={(e) => move(card.id, e.target.value as TrackerStage)}
                            className="field-input mt-0.5 py-1 text-xs"
                            aria-label={`Move ${card.company || "application"} to stage`}
                          >
                            {TRACKER_STAGES.map((s) => (
                              <option key={s.key} value={s.key}>{s.label}</option>
                            ))}
                          </select>
                        </label>
                        <button onClick={() => remove(card.id)} aria-label={`Remove application at ${card.company || "untitled company"}`} className="mt-4 min-h-[44px] shrink-0 px-2 text-[11px] text-[var(--color-ember-deep)] underline underline-offset-2">
                          <Icon name="close" />
                        </button>
                      </div>
                    </motion.li>
                  ))}
                  </AnimatePresence>
                </ul>
                )}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
