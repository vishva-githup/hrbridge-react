"use client";

import React, { memo, useEffect, useRef } from "react";

import type { SectionKey } from "./editorTypes";

/** The ⋮ mini menu pinned next to one rendered section on the sheet.
 * Reorder, hide, ask, and add live here now that the form cards are gone. */
export const SheetSectionMenu = memo(function SheetSectionMenu({
  sectionKey, title, top, visible, open, onToggle, onClose,
  canUp, canDown, onMoveUp, onMoveDown,
  hideable, hidden = false, onHide, onShow = () => {}, onAsk,
  actions,
}: {
  sectionKey: SectionKey;
  title: string;
  top: number;
  visible: boolean;
  open: boolean;
  onToggle: () => void;
  onClose: () => void;
  canUp: boolean;
  canDown: boolean;
  onMoveUp: () => void;
  onMoveDown: () => void;
  hideable: boolean;
  hidden?: boolean;
  onHide: () => void;
  onShow?: () => void;
  onAsk: () => void;
  actions: { label: string; run: () => void }[];
}) {
  const items: { label: string; run: () => void; disabled?: boolean }[] = [
    { label: "Move up", run: onMoveUp, disabled: !canUp },
    { label: "Move down", run: onMoveDown, disabled: !canDown },
    hideable ? (hidden ? { label: "Show section", run: onShow } : { label: "Hide section", run: onHide }) : null,
    { label: `Ask AI about ${title}`, run: onAsk },
    ...actions.map((a) => ({ ...a, disabled: false as const })),
  ].filter(Boolean) as { label: string; run: () => void; disabled?: boolean }[];
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const closeAndRefocus = () => {
    onClose();
    triggerRef.current?.focus({ preventScroll: true });
  };
  useEffect(() => {
    if (!open) return;
    const first = menuRef.current?.querySelector<HTMLElement>('[role="menuitem"]:not([disabled])');
    first?.focus({ preventScroll: true });
  }, [open]);
  const onMenuKeys = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      closeAndRefocus();
      return;
    }
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) return;
    e.preventDefault();
    const nodes = Array.from(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not([disabled])') ?? []);
    if (nodes.length === 0) return;
    const at = nodes.indexOf(document.activeElement as HTMLElement);
    let next: HTMLElement;
    if (e.key === "Home") next = nodes[0];
    else if (e.key === "End") next = nodes[nodes.length - 1];
    else if (e.key === "ArrowDown") next = nodes[(at + 1) % nodes.length];
    else next = nodes[(at - 1 + nodes.length) % nodes.length];
    next.focus();
  };
  return (
    <div data-sheet-menu data-key={sectionKey} className="absolute right-2 z-20 no-print" style={{ top: top + 8 }}>
      <button
        ref={triggerRef}
        type="button"
        onClick={onToggle}
        onKeyDown={(e) => { if (e.key === "Escape") closeAndRefocus(); }}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={`Options for ${title} section`}
        title={`Options for ${title}`}
        className={`flex h-11 w-11 items-center justify-center rounded-full border border-[var(--color-line)] bg-white text-lg font-bold shadow-md transition-opacity ${visible || open ? "opacity-100" : "opacity-70 hover:opacity-100 focus-visible:opacity-100"}`}
      >
        <span aria-hidden="true">⋮</span>
      </button>
      {open ? (
        <div
          ref={menuRef}
          role="menu"
          tabIndex={-1}
          aria-label={`${title} options`}
          onKeyDown={onMenuKeys}
          className="sheet-menu-pop absolute right-0 top-full z-30 mt-1 w-60 p-1"
          style={{ background: "var(--color-card)", borderRadius: 6, boxShadow: "inset 0 0 0 1px rgb(30 41 59 / 0.1), 0 24px 48px -20px rgb(30 41 59 / 0.4)" }}
        >
          {items.map((item) => (
            <button
              key={item.label}
              type="button"
              role="menuitem"
              disabled={item.disabled}
              onClick={() => { item.run(); closeAndRefocus(); }}
              className="menu-hover block min-h-[44px] w-full px-3 py-2 text-left text-sm font-semibold disabled:opacity-50"
            >
              {item.label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
});
