"use client";

/* =====================================================================
   HR BRIDGE LINK  (merge glue)          Belongs to: PART 2 - Resume Studio
   ---------------------------------------------------------------------
   WHAT THIS FILE DOES
   The popup "Send your application to HR Bridge".
     1. Asks the few details the HR team needs (name, email, phone ...).
     2. Exports the candidate's CURRENT resume as a Word file, using the
        same format / theme / page size they picked in the Studio.
     3. Sends details + file to the HR Bridge mail server (lib/hrbridge-link/client.ts).
   The Studio's own export code (api.exportDocx) is reused. Nothing in
   the Studio's backend was changed for this.
   ===================================================================== */

import { useEffect, useRef, useState } from "react";

import { Icon } from "@/components/Icon";
import { api, type Resume } from "@/lib/api";
import { sendApplication } from "@/lib/hrbridge-link/client";
import type { ApplyContext } from "@/lib/hrbridge-link/context";

// Same choices as the HR Bridge website's own resume form.
const EXPERIENCE_OPTIONS = ["Fresher", "1-2 Years", "2-3 Years", "3-6 Years", "6+ Years"];

const DOCX_TYPE = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

export interface SendPanelProps {
  context: ApplyContext;
  resume: Resume;
  formatId: string;
  themeId: string;
  formatName: string;
  jd: string;
  targetPages: number | null;
  pageSize: string;
  hiddenSections: string[];
  atsScore: number | null;
  onClose: () => void;
  onSent: () => void;
}

export function SendApplicationPanel({
  context, resume, formatId, themeId, formatName, jd, targetPages, pageSize, hiddenSections, atsScore, onClose, onSent,
}: SendPanelProps) {
  // Start from what the resume already says, so the candidate types as little as possible.
  const [name, setName] = useState(resume.name ?? "");
  const [email, setEmail] = useState(resume.email ?? "");
  const [phone, setPhone] = useState(resume.phone ?? "");
  const [experience, setExperience] = useState("");
  const [noticePeriod, setNoticePeriod] = useState("");
  const [currentCtc, setCurrentCtc] = useState("");
  const [expectedCtc, setExpectedCtc] = useState("");
  const [status, setStatus] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState("");
  const dialogRef = useRef<HTMLDivElement>(null);

  // Empty name/email on the resume? Fall back to the signed-in account.
  useEffect(() => {
    let active = true;
    const id = requestAnimationFrame(() => {
      void api.auth.me().then((user) => {
        if (!active) return;
        setName((v) => v || user.name);
        setEmail((v) => v || user.email);
      }).catch(() => undefined);
    });
    return () => {
      active = false;
      cancelAnimationFrame(id);
    };
  }, []);

  // Escape closes the popup, and the page behind does not scroll while it is open.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    dialogRef.current?.focus();
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
    };
  }, [onClose]);

  const submit = async () => {
    setError("");
    if (!name.trim()) return setError("Please enter your full name.");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())) return setError("Please enter a valid email address.");
    if (!/^[+\d][\d\s-]{8,17}$/.test(phone.trim())) return setError("Please enter a valid mobile number.");
    if (!experience) return setError("Please choose your experience.");

    setStatus("sending");
    try {
      // 1) Export the resume exactly as the candidate designed it.
      const blob = await api.exportDocx(resume, formatId, themeId, targetPages, jd, null, pageSize, hiddenSections);
      const stem = (name.trim() || "resume").replace(/[^a-z0-9]+/gi, "_").toLowerCase();
      const file = new File([blob], `${stem}_resume.docx`, { type: blob.type || DOCX_TYPE });

      // 2) Send it to HR Bridge.
      const result = await sendApplication(
        {
          name: name.trim(), email: email.trim(), phone: phone.trim(), experience,
          noticePeriod: noticePeriod.trim(), currentCtc: currentCtc.trim(), expectedCtc: expectedCtc.trim(),
          jobRole: context.jobRole, jobCode: context.jobCode, atsScore, formatName,
        },
        file,
      );
      if (result.ok) {
        setStatus("sent");
        onSent();
      } else {
        setStatus("idle");
        setError(result.message);
      }
    } catch (err) {
      setStatus("idle");
      setError(err instanceof Error ? err.message : "Could not prepare your resume. Please try again.");
    }
  };

  const busy = status === "sending";

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center p-4"
      style={{ background: "var(--color-scrim)" }}
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="hbl-send-title"
        tabIndex={-1}
        className="card max-h-[92vh] w-full max-w-xl overflow-y-auto p-5 sm:p-6"
      >
        {status === "sent" ? (
          <div className="space-y-4 py-4 text-center" role="status">
            <p className="mx-auto grid size-14 place-items-center rounded-full text-2xl" style={{ background: "var(--color-pine)", color: "#fff" }}>
              <Icon name="check" />
            </p>
            <h2 id="hbl-send-title" className="font-[family-name:var(--font-display)] text-2xl font-bold">Application sent</h2>
            <p className="text-sm text-[var(--color-ink-soft)]">
              HR Bridge received your resume{context.jobRole ? <> for <strong>{context.jobRole}</strong></> : null}. A confirmation email is on its way to <strong>{email}</strong>.
            </p>
            <div className="flex flex-wrap justify-center gap-2 pt-2">
              <a href={context.backUrl} className="btn-primary px-5 py-2.5 text-sm">Back to HR Bridge jobs</a>
              <button type="button" onClick={onClose} className="btn-secondary px-5 py-2.5 text-sm">Keep editing</button>
            </div>
          </div>
        ) : (
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (!busy) void submit();
            }}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="eyebrow">Apply with HR Bridge</p>
                <h2 id="hbl-send-title" className="mt-1 font-[family-name:var(--font-display)] text-2xl font-bold tracking-tight">
                  Send your application
                </h2>
                <p className="mt-1 text-sm text-[var(--color-ink-soft)]">
                  {context.jobRole || "General application"}{context.jobCode ? <span className="chip ml-2 border border-[var(--color-line)] bg-white">{context.jobCode}</span> : null}
                </p>
              </div>
              <button type="button" onClick={onClose} aria-label="Close" className="btn-secondary px-3 py-1.5 text-sm"><Icon name="close" /></button>
            </div>

            <p className="rounded-xl border border-[var(--color-line)] bg-[var(--color-paper)] px-4 py-3 text-sm">
              Your resume goes as a Word file in the <strong>{formatName || "chosen"}</strong> format.
              {atsScore !== null ? <> ATS score for this job: <strong>{atsScore}/100</strong>.</> : null}
            </p>

            <div className="grid gap-3 sm:grid-cols-2">
              <Field id="hbl-name" label="Full name *" value={name} onChange={setName} autoComplete="name" />
              <Field id="hbl-email" label="Email *" value={email} onChange={setEmail} type="email" autoComplete="email" />
              <Field id="hbl-phone" label="Mobile number *" value={phone} onChange={setPhone} type="tel" autoComplete="tel" />
              <div>
                <label htmlFor="hbl-exp" className="text-xs font-semibold text-[var(--color-muted)]">Experience *</label>
                <select id="hbl-exp" value={experience} onChange={(e) => setExperience(e.target.value)} className="field-input mt-1">
                  <option value="">Select experience</option>
                  {EXPERIENCE_OPTIONS.map((o) => <option key={o}>{o}</option>)}
                </select>
              </div>
              <Field id="hbl-notice" label="Notice period (months)" value={noticePeriod} onChange={setNoticePeriod} inputMode="numeric" />
              <Field id="hbl-current" label="Current CTC" value={currentCtc} onChange={setCurrentCtc} />
              <div className="sm:col-span-2">
                <Field id="hbl-expected" label="Expected CTC" value={expectedCtc} onChange={setExpectedCtc} />
              </div>
            </div>

            {error ? (
              <div role="alert" className="rounded-xl border-2 border-[var(--color-ember)] bg-white px-4 py-3 text-sm text-[var(--color-ember-deep)]">{error}</div>
            ) : null}

            <div className="flex flex-wrap justify-end gap-2">
              <button type="button" onClick={onClose} className="btn-secondary px-5 py-2.5 text-sm">Cancel</button>
              <button type="submit" disabled={busy} className="btn-primary px-6 py-2.5 text-sm disabled:opacity-50">
                {busy ? "Sending…" : <>Send application <Icon name="arrow_forward" /></>}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

function Field({
  id, label, value, onChange, type = "text", autoComplete, inputMode,
}: {
  id: string; label: string; value: string; onChange: (v: string) => void;
  type?: string; autoComplete?: string; inputMode?: "numeric";
}) {
  return (
    <div>
      <label htmlFor={id} className="text-xs font-semibold text-[var(--color-muted)]">{label}</label>
      <input
        id={id} type={type} value={value} onChange={(e) => onChange(e.target.value)}
        autoComplete={autoComplete} inputMode={inputMode} className="field-input mt-1"
      />
    </div>
  );
}
