"use client";

import Link from "next/link";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { UI_SPRING } from "@/lib/motion";
import { useEffect, useRef, useState } from "react";

import {
  api,
  listTracker,
  loadLocal,
  newLocalId,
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
  // The open note editor takes focus so the keyboard can type straight in.
  const noteRef = useRef<HTMLTextAreaElement | null>(null);
  const reduceMotion = useReducedMotion();
  // House spring lives in lib/motion so every surface settles the same way.
  const [mounted, setMounted] = useState(false);
  const [formats, setFormats] = useState<FormatInfo[]>([]);
  const authed = useRequireAuth();

  // LocalStorage-backed lists differ between server and client —
  // first paint is a skeleton on both sides, then the real board.
  useEffect(() => {
    const id = requestAnimationFrame(() => setMounted(true));
    return () => cancelAnimationFrame(id);
  }, []);
  const [wins, setWins] = useState<{ by_kind: Record<string, number>; win_rate_by_format: Record<string, number> } | null>(null);

  const refreshWins = () => {
    void api.outcomes.summary().then((s) => setWins({ by_kind: s.by_kind, win_rate_by_format: s.win_rate_by_format })).catch(() => undefined);
  };

  useEffect(() => {
    if (!authed) return;
    refreshWins();
    api.formats().then((f) => setFormats(f.formats)).catch(() => undefined);
  }, [authed]);

  const persist = (next: TrackerItem[]) => {
    setItems(next);
    saveTracker(next);
  };

  const add = () => {
    if (!company.trim() && !role.trim()) return;
    const local = loadLocal();
    persist([freshItem(company.trim(), role.trim(), null, local.jd ?? "", formatId.trim()), ...items]);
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
    // (deduped per stage so dragging back and forth counts once).
    if (item && ["screening", "interview", "offer", "rejected"].includes(stage) && item.outcomeLogged !== stage) {
      persist(items.map((i) => (i.id === id ? { ...i, stage, outcomeLogged: stage } : i)));
      void api.outcomes
        .log({ kind: stage, company: item.company, role: item.role, format_id: item.formatId ?? "" })
        .catch(() => undefined);
    }
  };

  const saveNote = (id: string, notes: string) =>
    persist(items.map((item) => (item.id === id ? { ...item, notes } : item)));

  const remove = (id: string) => persist(items.filter((item) => item.id !== id));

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
          <button onClick={refreshWins} className="ml-auto text-xs font-semibold text-[var(--color-muted)] underline underline-offset-2 hover:text-[var(--color-ink)]">Refresh</button>
        </div>
      </section>

      <section className="card glass p-4" aria-label="Log an application">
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
            <span className="text-xs font-semibold text-[var(--color-muted)]">Format used <span className="font-normal">(optional)</span></span>
            <select value={formatId} onChange={(e) => setFormatId(e.target.value)} className="field-input mt-1">
              <option value="">No specific format</option>
              {formats.map((f) => (
                <option key={f.id} value={f.id}>{f.name}{f.ats_safe ? " · ATS-safe" : ""}</option>
              ))}
            </select>
          </label>
          <button onClick={add} disabled={!company.trim() && !role.trim()} className="btn-primary flex items-center gap-2 px-5 py-2.5 text-sm disabled:opacity-50">
            <Icon name="add" /> Log application
          </button>
          <Link href="/jobs" className="btn-secondary flex items-center gap-2 px-5 py-2.5 text-sm">Score it in Jobs <Icon name="arrow_forward" /></Link>
        </div>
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
                      <p className="truncate font-bold">{card.company || "Untitled company"}</p>
                      {card.role ? <p className="truncate text-xs text-[var(--color-muted)]">{card.role} · {card.applied_at}</p> : <p className="text-xs tabular-nums text-[var(--color-muted)]">{card.applied_at}</p>}
                      {card.coverage !== null ? (
                        <p className="chip mt-1.5 inline-block font-bold tabular-nums" style={{ background: "var(--color-pine)", color: "#fff" }}>
                          {card.coverage}% fit at apply
                        </p>
                      ) : null}
                      {openNote === card.id ? (
                        <textarea
                          ref={(node) => {
                            if (node && node !== noteRef.current) {
                              noteRef.current = node;
                              node.focus();
                            }
                          }}
                          aria-label={`Note for application at ${card.company || "untitled company"}`}
                          defaultValue={card.notes}
                          onBlur={(e) => {
                            saveNote(card.id, e.target.value);
                            setOpenNote(null);
                          }}
                          rows={3}
                          placeholder="Next step, contact, follow-up date…"
                          className="field-input mt-2"
                        />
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
                        <button onClick={() => remove(card.id)} aria-label={`Remove application at ${card.company || "untitled company"}`} className="mt-4 shrink-0 px-1 text-[11px] text-[var(--color-ember-deep)] underline underline-offset-2">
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
