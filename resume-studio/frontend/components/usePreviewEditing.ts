"use client";

import { useEffect, useRef } from "react";

import type { Resume } from "@/lib/api";

/**
 * Every data-rf field on the sheet is formattable except section headings.
 * Name is explicitly included. The backend allowlist stays exactly b/i/u,
 * so sanitize + plain-text measurement share the same contract.
 * Contact and structural fields (email, dates, school…) always commit as
 * plain text: markup stored in an email or a date is invisible at best and
 * breaks mailto/parse consumers at worst.
 */
const PLAIN_LEAFS = new Set(["email", "phone", "location", "company", "dates", "school", "venue", "year", "url"]);

export function isRichField(path: string | null): boolean {
  if (!path) return false;
  const parts = path.split(".");
  return !PLAIN_LEAFS.has(parts[parts.length - 1]);
}

/** Human label for a sheet field path, so editable regions announce
 * themselves instead of reading as anonymous text fragments. */
export function fieldLabel(path: string): string {
  const parts = path.split(".");
  const cap = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);
  if (path === "name") return "Name";
  if (path === "email") return "Email";
  if (path === "phone") return "Phone";
  if (path === "location") return "Location";
  if (path === "summary") return "Summary";
  if (path === "languages") return "Languages";
  if (parts[0] === "skills") return `Skill ${Number(parts[1]) + 1}`;
  if (parts[0] === "experience") {
    const job = Number(parts[1]) + 1;
    if (parts[2] === "bullets") return `Job ${job} bullet ${Number(parts[3]) + 1}`;
    return `Job ${job} ${parts[2]}`;
  }
  if (parts[0] === "education") return `Education ${Number(parts[1]) + 1} ${parts[2]}`;
  if (parts[0] === "projects") return `Project ${Number(parts[1]) + 1} ${parts[2]}`;
  if (parts[0] === "publications") return `Publication ${Number(parts[1]) + 1} ${parts[2]}`;
  if (parts[0] === "certifications") return `Certification ${Number(parts[1]) + 1}`;
  if (parts[0] === "courses") return `Course ${Number(parts[1]) + 1}`;
  if (parts[0] === "awards") return `Award ${Number(parts[1]) + 1}`;
  return cap(parts[0] || path);
}

/** Strip everything except the backend's exact inline tags (<b>, <i>,
 * <u>; strong/em are folded onto them). Pasted markup can never inject. */
export function sanitizeRich(html: string): string {
  const tpl = document.createElement("template");
  tpl.innerHTML = html;
  const out: string[] = [];
  const walk = (node: Node): void => {
    node.childNodes.forEach((child) => {
      if (child.nodeType === Node.TEXT_NODE) {
        out.push(child.textContent ?? "");
        return;
      }
      if (child.nodeType !== Node.ELEMENT_NODE) return;
      const tag = (child as HTMLElement).tagName.toLowerCase();
      if (tag === "b" || tag === "strong") {
        out.push("<b>");
        walk(child);
        out.push("</b>");
      } else if (tag === "i" || tag === "em") {
        out.push("<i>");
        walk(child);
        out.push("</i>");
      } else if (tag === "u") {
        out.push("<u>");
        walk(child);
        out.push("</u>");
      } else {
        walk(child);
      }
    });
  };
  walk(tpl.content);
  return out.join("").replace(/\s+/g, " ").trim();
}

/** Pure field write: the same rules the live commit uses, without touching
 * state. Lets toolbar actions fold a half-typed field into their patch
 * instead of silently dropping the keystrokes. */
export function applyFieldEdit(base: Resume | null, path: string, raw: string): Resume | null {
  const text = raw.replace(/\s+/g, " ").trim();
  const parts = path.split(".");
  const current = base;
  if (parts.length === 0 || !current) return current;
  const at = (arr: string[], i: number) => (Number.isInteger(i) && i >= 0 && i < arr.length ? arr[i] : undefined);
  const plain = (s: string) => s.replace(/<[^>]*>/g, "").trim();
  if (parts[0] === "summary" && parts.length === 1) {
    // Clearing the summary clears it. Reverting silently made the field
    // look uneditable and the old text reappeared on the next render.
    return { ...current, summary: raw.trim() };
  }
  if (parts[0] === "skills" && parts.length === 2) {
    const i = Number(parts[1]);
    if (at(current.skills, i) === undefined) return current;
    if (!text) {
      // Clearing a skill removes it, same contract as bullets.
      return { ...current, skills: current.skills.filter((_, k) => k !== i) };
    }
    const skills = [...current.skills];
    skills[i] = text;
    return { ...current, skills };
  }
  if (parts[0] === "languages" && parts.length === 1) {
    return { ...current, languages: text ? text.split(",").map((s) => s.trim()).filter(Boolean) : [] };
  }
  if (parts[0] === "languages" && parts.length === 2) {
    const i = Number(parts[1]);
    if (at(current.languages, i) === undefined) return current;
    const languages = text
      ? current.languages.map((l, k) => (k === i ? text : l))
      : current.languages.filter((_, k) => k !== i);
    return { ...current, languages };
  }
  if (parts[0] === "experience" && parts.length >= 3) {
    const j = Number(parts[1]);
    const job = current.experience[j];
    if (!job) return current;
    let updated = job;
    if (parts[2] === "bullets" && parts.length === 4) {
      const b = Number(parts[3]);
      if (job.bullets[b] === undefined) return current;
      if (!text) {
        // Clearing a bullet removes it (keeping one empty bullet when
        // it is the job's only line, so the field never vanishes).
        const kept = job.bullets.filter((_, k) => k !== b);
        updated = { ...job, bullets: kept.length > 0 ? kept : [""] };
      } else {
        const bullets = [...job.bullets];
        bullets[b] = text;
        updated = { ...job, bullets };
      }
    } else if ((parts[2] === "title" || parts[2] === "company" || parts[2] === "dates") && parts.length === 3) {
      // Blank scalars are allowed (a title can be cleared); a job with no
      // title, company, dates, or bullets left is pruned so abandoned
      // "add job" clicks never leave phantom roles behind.
      updated = { ...job, [parts[2]]: text };
    } else {
      return current;
    }
    const jobEmpty =
      !plain(updated.title) && !plain(updated.company) && !plain(updated.dates ?? "") &&
      updated.bullets.every((b) => !plain(b));
    const experience = jobEmpty
      ? current.experience.filter((_, k) => k !== j)
      : current.experience.map((item, k) => (k === j ? updated : item));
    return { ...current, experience };
  }
  if (parts[0] === "education" && parts.length === 3) {
    const i = Number(parts[1]);
    if (!current.education[i] || (parts[2] !== "degree" && parts[2] !== "school" && parts[2] !== "dates")) return current;
    const updated = { ...current.education[i], [parts[2]]: text };
    if (!plain(updated.degree) && !plain(updated.school) && !plain(updated.dates ?? "")) {
      return { ...current, education: current.education.filter((_, k) => k !== i) };
    }
    const education = current.education.map((e, k) => (k === i ? updated : e));
    return { ...current, education };
  }
  if (parts[0] === "projects" && parts.length === 3) {
    const i = Number(parts[1]);
    if (!current.projects[i] || (parts[2] !== "name" && parts[2] !== "detail")) return current;
    const updated = { ...current.projects[i], [parts[2]]: text };
    if (!plain(updated.name) && !plain(updated.detail)) {
      return { ...current, projects: current.projects.filter((_, k) => k !== i) };
    }
    const projects = current.projects.map((p, k) => (k === i ? updated : p));
    return { ...current, projects };
  }
  if ((parts[0] === "certifications" || parts[0] === "courses" || parts[0] === "awards") && parts.length === 2) {
    const i = Number(parts[1]);
    const list = current[parts[0]];
    if (!Array.isArray(list) || list[i] === undefined) return current;
    if (!text) return { ...current, [parts[0]]: list.filter((_, k) => k !== i) };
    const next = [...list];
    next[i] = text;
    return { ...current, [parts[0]]: next };
  }
  if (parts[0] === "publications" && parts.length === 3) {
    const i = Number(parts[1]);
    if (!current.publications[i] || (parts[2] !== "title" && parts[2] !== "venue" && parts[2] !== "year" && parts[2] !== "url")) return current;
    const updated = { ...current.publications[i], [parts[2]]: text };
    if (!plain(updated.title) && !plain(updated.venue ?? "") && !plain(updated.year ?? "") && !plain(updated.url ?? "")) {
      return { ...current, publications: current.publications.filter((_, k) => k !== i) };
    }
    const publications = current.publications.map((p, k) => (k === i ? updated : p));
    return { ...current, publications };
  }
  if (parts[0] === "name" && parts.length === 1) {
    // A cleared name stays cleared (the identity form shows its placeholder);
    // silently restoring the old name made the field feel broken.
    return { ...current, name: raw.trim() };
  }
  if (parts[0] === "email" && parts.length === 1) {
    return { ...current, email: raw.trim() };
  }
  if (parts[0] === "phone" && parts.length === 1) {
    return { ...current, phone: raw.trim() };
  }
  if (parts[0] === "location" && parts.length === 1) {
    return { ...current, location: raw.trim() };
  }
  return current;
}

export function usePreviewEditing({
  setResume,
  previewActive,
  hasHtml,
  onEnterEdit,
  onEditStart,
}: {
  setResume: React.Dispatch<React.SetStateAction<Resume | null>>;
  previewActive: boolean;
  hasHtml: boolean;
  /** Fired when a field is clicked while edit mode is off: the click itself
      turns editing on, so there is no dead toggle to discover first. */
  onEnterEdit?: () => void;
  /** Fired with the field path when in-place editing starts, and with null
      when it commits, cancels, or blurs away. */
  onEditStart?: (path: string | null) => void;
}) {
  const previewRef = useRef<HTMLDivElement>(null);
  const editingEl = useRef<HTMLElement | null>(null);
  const originalMap = useRef(new WeakMap<HTMLElement, string>());

  // Fields stay editable across commits so double-click word selection
  // works natively: the element is already editable before the first
  // mousedown of the sequence, so the browser never resets its click
  // counter mid gesture. New nodes from each render are covered too.
  // Runs after every render on purpose: rendered HTML swaps nodes often.
  useEffect(() => {
    if (!previewActive) return;
    const root = previewRef.current;
    if (!root) return;
    root.querySelectorAll("[data-rf]").forEach((node) => {
      const el = node as HTMLElement;
      if (el.getAttribute("contenteditable") !== "true") {
        el.setAttribute("contenteditable", "true");
      }
      // List items keep their list semantics: a textbox role on an li
      // breaks the ul contract (and screen readers already announce the
      // editable bullet text itself).
      if (el.tagName === "LI") return;
      if (el.getAttribute("role") !== "textbox") el.setAttribute("role", "textbox");
      if (el.getAttribute("aria-multiline") !== "false") el.setAttribute("aria-multiline", "false");
      const path = el.getAttribute("data-rf") || "";
      const label = path ? fieldLabel(path) : "";
      if (label && el.getAttribute("aria-label") !== label) el.setAttribute("aria-label", label);
    });
  });

  function commitPreviewField(path: string, raw: string) {
    setResume((current) => applyFieldEdit(current, path, raw));
  }

  /** Snapshot a field for Escape-cancel: rich fields keep their HTML so
   * cancelling an edit never strips pre-existing <b>/<i>/<u> formatting. */
  function originalFor(el: HTMLElement): string {
    const path = el.getAttribute("data-rf");
    return isRichField(path) ? el.innerHTML : el.innerText;
  }

  function endPreviewEdit(commit: boolean) {
    const el = editingEl.current;
    editingEl.current = null;
    if (!el || !el.isConnected) {
      onEditStart?.(null);
      return;
    }
    const path = el.getAttribute("data-rf");
    const original = originalMap.current.get(el) ?? el.getAttribute("data-rf-original") ?? "";
    originalMap.current.delete(el);
    el.removeAttribute("data-rf-original");
    if (commit && path) {
      // Rich fields commit sanitized markup (only the backend's exact
      // <b>/<i>/<u> set survives); everywhere else commits plain text so
      // markup can never leak into contact fields and ATS text stays clean.
      // Contenteditable stays on so the next double-click starts from an
      // already-editable element and the word selection survives.
      commitPreviewField(path, isRichField(path) ? sanitizeRich(el.innerHTML) : el.innerText);
    } else {
      if (path && isRichField(path)) el.innerHTML = original;
      else el.innerText = original;
    }
    onEditStart?.(null);
  }

  const onPreviewMouseDown = (e: React.MouseEvent) => {
    if (!hasHtml) return;
    // Clicking any field turns editing on — the toggle button is an
    // explicit door, never a required one.
    if (!previewActive) onEnterEdit?.();
    // Links inside the sheet (emails, profiles) never navigate mid-edit on a
    // plain click, but Ctrl/Cmd/middle clicks still open them like links.
    const anchor = (e.target as HTMLElement).closest?.("a[href]");
    if (anchor && e.button === 0 && !e.ctrlKey && !e.metaKey && !e.shiftKey) e.preventDefault();
    const target = (e.target as HTMLElement).closest?.("[data-rf]") as HTMLElement | null;
    if (!target || target === editingEl.current) return;
    // Commit any half-typed field first, then track this one. Zero DOM
    // mutations here on purpose: setting attributes during mousedown
    // resets the browser click counter and the second click of a
    // double-click lands as a caret instead of a word selection. Original
    // text for Escape-cancel lives in a WeakMap, fields are already
    // editable from the effect above.
    endPreviewEdit(true);
    originalMap.current.set(target, originalFor(target));
    editingEl.current = target;
    onEditStart?.(target.getAttribute("data-rf"));
  };

  /** Keyboard users Tab into fields without any mousedown. Track the newly
   * focused field (committing the previous one) so Enter, Escape, paste,
   * and blur all act on the field actually being typed in instead of the
   * last clicked one — previously Tab-typed text could silently vanish. */
  const onPreviewFocus = (e: React.FocusEvent) => {
    if (!hasHtml) return;
    const target = (e.target as HTMLElement).closest?.("[data-rf]") as HTMLElement | null;
    if (!target || target === editingEl.current) return;
    endPreviewEdit(true);
    originalMap.current.set(target, originalFor(target));
    editingEl.current = target;
    onEditStart?.(target.getAttribute("data-rf"));
  };

  const onPreviewDoubleClick = (e: React.MouseEvent) => {
    if (!hasHtml) return;
    const target = (e.target as HTMLElement).closest?.("[data-rf]") as HTMLElement | null;
    if (!target || !previewRef.current?.contains(target)) return;
    // Deterministic word selection: the browser default is flaky when
    // contenteditable state flips mid gesture, so select the word under
    // the cursor explicitly. Drag and keyboard selection keep working.
    try {
      e.preventDefault();
    } catch {
      /* selection still applies */
    }
    const sel = window.getSelection();
    if (!sel) return;
    let sawCaret = false;
    try {
      const caret = typeof document.caretRangeFromPoint === "function"
        ? document.caretRangeFromPoint(e.clientX, e.clientY)
        : null;
      const node = caret?.startContainer ?? null;
      if (caret && node && node.nodeType === Node.TEXT_NODE) {
        sawCaret = true;
        const text = node.textContent ?? "";
        let start = Math.min(caret.startOffset, text.length);
        let end = start;
        while (start > 0 && /\S/.test(text[start - 1] ?? "")) start -= 1;
        while (end < text.length && /\S/.test(text[end] ?? "")) end += 1;
        if (end > start) {
          const word = document.createRange();
          word.setStart(node, start);
          word.setEnd(node, end);
          sel.removeAllRanges();
          sel.addRange(word);
          return;
        }
      }
    } catch {
      /* fall through to field selection */
    }
    // Double-clicking whitespace in a non-empty field selects nothing, not
    // the whole field: select-all here surprised users mid-summary.
    if (sawCaret && target.innerText.trim()) return;
    const all = document.createRange();
    all.selectNodeContents(target);
    sel.removeAllRanges();
    sel.addRange(all);
  };

  const onPreviewKeyDown = (e: React.KeyboardEvent) => {
    const el = editingEl.current;
    if (!el) return;
    if (e.key === "Enter" && !e.shiftKey) {
      // Enter saves and stays in the same field, caret at the end, so the
      // user can keep typing or select words to format without hunting
      // back. Rendering defers while this field stays tracked as editing.
      e.preventDefault();
      const path = el.getAttribute("data-rf");
      endPreviewEdit(true);
      originalMap.current.set(el, originalFor(el));
      editingEl.current = el;
      onEditStart?.(path);
      try {
        const range = document.createRange();
        range.selectNodeContents(el);
        range.collapse(false);
        const sel = window.getSelection();
        sel?.removeAllRanges();
        sel?.addRange(range);
      } catch {
        /* caret placement is best-effort */
      }
      el.focus({ preventScroll: true });
    } else if (e.key === "Escape") {
      // Cancel restores the original text but keeps focus on the field so
      // the user can retry immediately instead of hunting back to it.
      e.preventDefault();
      endPreviewEdit(false);
      originalMap.current.set(el, originalFor(el));
      editingEl.current = el;
      onEditStart?.(el.getAttribute("data-rf"));
      el.focus({ preventScroll: true });
    }
  };

  const onPreviewPaste = (e: React.ClipboardEvent) => {
    const el = editingEl.current;
    if (!el || !(e.target as HTMLElement).closest?.("[data-rf]")) return;
    e.preventDefault();
    const text = e.clipboardData?.getData("text/plain") ?? "";
    if (typeof document.execCommand === "function") {
      document.execCommand("insertText", false, text);
    } else {
      el.innerText += text;
    }
  };

  const onPreviewBlur = (e: React.FocusEvent) => {
    const el = editingEl.current;
    if (el && e.relatedTarget !== el && !previewRef.current?.contains(e.relatedTarget as Node)) endPreviewEdit(true);
  };

  /** Read the half-typed field WITHOUT detaching it. Undo snapshots taken
   * right before a structural action include the just-typed text, while the
   * structural action itself still folds the pending edit for real. */
  function peekPendingEdit(): { path: string; value: string } | null {
    const el = editingEl.current;
    if (!el || !el.isConnected) return null;
    const path = el.getAttribute("data-rf");
    if (!path) return null;
    return { path, value: isRichField(path) ? sanitizeRich(el.innerHTML) : el.innerText };
  }

  /** Detach any half-typed field and hand back its pending edit without
   * committing it, so a structural action can fold the keystrokes into its
   * own patch instead of dropping them. Returns null when idle. */
  function readPendingEdit(): { path: string; value: string } | null {
    const el = editingEl.current;
    editingEl.current = null;
    if (!el || !el.isConnected) {
      onEditStart?.(null);
      return null;
    }
    const path = el.getAttribute("data-rf");
    originalMap.current.delete(el);
    el.removeAttribute("data-rf-original");
    onEditStart?.(null);
    if (!path) return null;
    return { path, value: isRichField(path) ? sanitizeRich(el.innerHTML) : el.innerText };
  }

  return { previewRef, editingRef: editingEl, endPreviewEdit, readPendingEdit, peekPendingEdit, onPreviewMouseDown, onPreviewDoubleClick, onPreviewKeyDown, onPreviewPaste, onPreviewBlur, onPreviewFocus };
}
