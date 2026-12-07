"use client";

import { useRef } from "react";

import type { Resume } from "@/lib/api";

/**
 * In-preview editing: every editable node carries data-rf="path.to.field"
 * from the server. Clicking one makes it editable in place; blur or Enter
 * commits back into the resume, Esc restores. Empty commits are ignored —
 * deletion stays in the sidebar where it asks first.
 *
 * Function declarations (not const arrows) inside the hook so callers can
 * invoke endPreviewEdit from effects without stale closures.
 */
export function usePreviewEditing({
  setResume,
  previewActive,
  hasHtml,
  onEnterEdit,
}: {
  setResume: React.Dispatch<React.SetStateAction<Resume | null>>;
  previewActive: boolean;
  hasHtml: boolean;
  /** Fired when a field is clicked while edit mode is off: the click itself
      turns editing on, so there is no dead toggle to discover first. */
  onEnterEdit?: () => void;
}) {
  const previewRef = useRef<HTMLDivElement>(null);
  const editingEl = useRef<HTMLElement | null>(null);

  function commitPreviewField(path: string, raw: string) {
    const text = raw.replace(/\s+/g, " ").trim();
    const parts = path.split(".");
    if (parts.length === 0) return;
    setResume((current) => {
      if (!current) return current;
      const at = (arr: string[], i: number) => (Number.isInteger(i) && i >= 0 && i < arr.length ? arr[i] : undefined);
      if (parts[0] === "summary" && parts.length === 1) {
        const next = raw.trim();
        return next ? { ...current, summary: next } : current;
      }
      if (parts[0] === "skills" && parts.length === 2) {
        const i = Number(parts[1]);
        if (at(current.skills, i) === undefined || !text) return current;
        const skills = [...current.skills];
        skills[i] = text;
        return { ...current, skills };
      }
      if (parts[0] === "languages" && parts.length === 1) {
        if (!text) return current;
        return { ...current, languages: text.split(",").map((s) => s.trim()).filter(Boolean) };
      }
      if (parts[0] === "experience" && parts.length >= 3) {
        const j = Number(parts[1]);
        if (!current.experience[j]) return current;
        const experience = current.experience.map((job, k) => {
          if (k !== j) return job;
          if (parts[2] === "bullets" && parts.length === 4) {
            const b = Number(parts[3]);
            if (job.bullets[b] === undefined || !text) return job;
            const bullets = [...job.bullets];
            bullets[b] = text;
            return { ...job, bullets };
          }
          if ((parts[2] === "title" || parts[2] === "company" || parts[2] === "dates") && parts.length === 3) {
            if (!text && parts[2] === "title") return job;
            return { ...job, [parts[2]]: text };
          }
          return job;
        });
        return { ...current, experience };
      }
      if (parts[0] === "education" && parts.length === 3) {
        const i = Number(parts[1]);
        if (!current.education[i] || (parts[2] !== "degree" && parts[2] !== "school" && parts[2] !== "dates")) return current;
        if (!text && parts[2] === "degree") return current;
        const education = current.education.map((e, k) => (k === i ? { ...e, [parts[2]]: text } : e));
        return { ...current, education };
      }
      if (parts[0] === "projects" && parts.length === 3) {
        const i = Number(parts[1]);
        if (!current.projects[i] || (parts[2] !== "name" && parts[2] !== "detail")) return current;
        if (!text && parts[2] === "name") return current;
        const projects = current.projects.map((p, k) => (k === i ? { ...p, [parts[2]]: text } : p));
        return { ...current, projects };
      }
      if ((parts[0] === "certifications" || parts[0] === "courses" || parts[0] === "awards") && parts.length === 2) {
        const i = Number(parts[1]);
        const list = current[parts[0]];
        if (!Array.isArray(list) || list[i] === undefined || !text) return current;
        const next = [...list];
        next[i] = text;
        return { ...current, [parts[0]]: next };
      }
      if (parts[0] === "publications" && parts.length === 3) {
        const i = Number(parts[1]);
        if (!current.publications[i] || (parts[2] !== "title" && parts[2] !== "venue" && parts[2] !== "year")) return current;
        if (!text && parts[2] === "title") return current;
        const publications = current.publications.map((p, k) => (k === i ? { ...p, [parts[2]]: text } : p));
        return { ...current, publications };
      }
      return current;
    });
  }

  function endPreviewEdit(commit: boolean) {
    const el = editingEl.current;
    editingEl.current = null;
    if (!el || !el.isConnected) return;
    const path = el.getAttribute("data-rf");
    const original = el.getAttribute("data-rf-original") ?? "";
    el.removeAttribute("contenteditable");
    el.removeAttribute("data-rf-original");
    if (commit && path) commitPreviewField(path, el.innerText);
    else el.innerText = original;
  }

  const onPreviewMouseDown = (e: React.MouseEvent) => {
    if (!hasHtml) return;
    // Clicking any field turns editing on — the toggle button is an
    // explicit door, never a required one.
    if (!previewActive) onEnterEdit?.();
    const target = (e.target as HTMLElement).closest?.("[data-rf]") as HTMLElement | null;
    if (!target || target === editingEl.current) return;
    // Commit any half-typed field first, then make this one editable with
    // the caret exactly where the pointer landed.
    e.preventDefault();
    endPreviewEdit(true);
    target.setAttribute("data-rf-original", target.innerText);
    target.setAttribute("contenteditable", "true");
    target.focus({ preventScroll: true });
    const range = typeof document.caretRangeFromPoint === "function"
      ? document.caretRangeFromPoint(e.clientX, e.clientY)
      : null;
    if (range) {
      const sel = window.getSelection();
      sel?.removeAllRanges();
      sel?.addRange(range);
    }
    editingEl.current = target;
  };

  const onPreviewKeyDown = (e: React.KeyboardEvent) => {
    const el = editingEl.current;
    if (!el) return;
    if (e.key === "Enter" && !e.shiftKey) {
      // Every preview field is single-line prose: Enter saves, always.
      e.preventDefault();
      endPreviewEdit(true);
      el.blur();
    } else if (e.key === "Escape") {
      e.preventDefault();
      endPreviewEdit(false);
      el.blur();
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

  return { previewRef, editingRef: editingEl, endPreviewEdit, onPreviewMouseDown, onPreviewKeyDown, onPreviewPaste, onPreviewBlur };
}
