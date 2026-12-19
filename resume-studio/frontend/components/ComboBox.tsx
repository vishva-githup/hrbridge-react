"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { UI_SPRING } from "@/lib/motion";
import { useEffect, useId, useRef, useState } from "react";

import { Icon } from "@/components/Icon";

/**
 * A real dropdown that also accepts free text (WAI-APG combobox pattern):
 * button/ArrowDown opens the listbox, arrows move, Enter picks, Escape
 * closes, typing filters, and anything typed stays as the value.
 */
export function ComboBox({
  id,
  label,
  value,
  onChange,
  options,
  placeholder,
  onEnter,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (next: string) => void;
  options: string[];
  placeholder?: string;
  onEnter?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [highlight, setHighlight] = useState(-1);
  const boxRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listId = useId();
  const query = value.trim().toLowerCase();
  const reduceMotion = useReducedMotion();
  // House spring lives in lib/motion so every surface settles the same way.
  const filtered = query
    ? options.filter((o) => o.toLowerCase().includes(query))
    : options;
  // Navigation is capped at what actually renders (60 rows): highlighting
  // an unrendered option let Enter pick something invisible.
  const renderedCount = Math.min(filtered.length, 60);
  const activeId = highlight >= 0 && highlight < renderedCount ? `${listId}-${highlight}` : undefined;

  // Keep the highlighted row visible inside the scrollable listbox.
  useEffect(() => {
    if (!open || highlight < 0) return;
    document.getElementById(`${listId}-${highlight}`)?.scrollIntoView({ block: "nearest" });
  }, [highlight, open, listId]);

  // Dismiss on outside pointer; Escape closes and hands focus back.
  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        inputRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open ]);

  const pick = (next: string) => {
    onChange(next);
    setOpen(false);
    setHighlight(-1);
    inputRef.current?.focus();
  };

  const onInputKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (!open) {
        setOpen(true);
        setHighlight(0);
        return;
      }
      setHighlight((h) => (renderedCount === 0 ? -1 : (h + 1) % renderedCount));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) {
        setOpen(true);
        setHighlight(renderedCount - 1);
        return;
      }
      setHighlight((h) => (renderedCount === 0 ? -1 : (h - 1 + renderedCount) % renderedCount));
    } else if (e.key === "Enter") {
      if (open && highlight >= 0 && highlight < renderedCount) {
        e.preventDefault();
        pick(filtered[highlight]);
        return;
      }
      // Typed-open with no highlight: Enter still means submit. Close the
      // list (typed text stays as the value) and fire the submit action
      // instead of silently doing nothing.
      if (open) setOpen(false);
      onEnter?.();
    }
  };

  return (
    <div ref={boxRef} className="relative">
      <span id={`${id}-label`} className="text-xs font-semibold text-[var(--color-muted)]">{label}</span>
      <div className="relative mt-1">
        <input
          ref={inputRef}
          id={id}
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-activedescendant={activeId}
          aria-labelledby={`${id}-label`}
          value={value}
          onChange={(e) => {
            onChange(e.target.value);
            setOpen(true);
            setHighlight(-1);
          }}
          onFocus={() => setHighlight(-1)}
          onKeyDown={onInputKey}
          placeholder={placeholder}
          autoComplete="off"
          className="field-input pr-11"
        />
        <button
          type="button"
          onClick={() => {
            setOpen((v) => !v);
            setHighlight(-1);
            inputRef.current?.focus();
          }}
          aria-expanded={open}
          aria-label={open ? `Close ${label} options` : `Open ${label} options`}
          className="absolute top-1/2 right-1 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full text-[var(--color-muted)] transition-colors hover:bg-[var(--color-paper)] hover:text-[var(--color-ink)]"
        >
          <motion.span
            aria-hidden="true"
            className="inline-block"
            animate={{ rotate: open ? 180 : 0 }}
            transition={reduceMotion ? { duration: 0.15 } : UI_SPRING}
          >
            <Icon name="arrow_downward" />
          </motion.span>
        </button>
      </div>
      <AnimatePresence>
      {open ? (
        <motion.ul
          id={listId}
          role="listbox"
          aria-labelledby={`${id}-label`}
          className="absolute z-30 mt-1 max-h-60 w-full origin-top overflow-auto rounded-2xl border border-[var(--color-line)] bg-white py-1 shadow-xl"
          style={{ boxShadow: "0 24px 48px -20px rgb(30 41 59 / 0.4)", transformOrigin: "top center" }}
          initial={reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.98, y: -4 }}
          animate={reduceMotion ? { opacity: 1 } : { opacity: 1, scale: 1, y: 0 }}
          exit={reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.98, y: -4 }}
          transition={reduceMotion ? { duration: 0.15 } : UI_SPRING}
        >
          {filtered.length > 0 ? (
            filtered.slice(0, 60).map((option, i) => (
              <li
                key={option}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={i === highlight}
                onMouseDown={(e) => {
                  // Fire before the input loses focus so the pick lands.
                  e.preventDefault();
                  pick(option);
                }}
                onMouseEnter={() => setHighlight(i)}
                className="flex min-h-[44px] cursor-pointer items-center px-3 py-2 text-sm font-semibold"
                style={i === highlight ? { background: "var(--color-paper)", color: "var(--color-pine-deep)" } : undefined}
              >
                {option}
              </li>
            ))
          ) : (
            <li
              role="option"
              aria-selected="false"
              aria-disabled="true"
              className="px-3 py-2.5 text-xs text-[var(--color-muted)]"
            >
              No saved matches. Your typed text is used as-is.
            </li>
          )}
        </motion.ul>
      ) : null}
      </AnimatePresence>
    </div>
  );
}
