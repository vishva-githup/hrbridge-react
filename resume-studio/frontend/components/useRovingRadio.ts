"use client";

import { useCallback, useRef } from "react";

/**
 * WAI-APG radiogroup support for groups rendered as buttons with
 * role="radio": arrows move focus and select (selection follows focus),
 * Home/End jump, and only the checked option sits in the tab order.
 *
 * Returns a tuple — [groupRef, onKeyDown, tabIndexFor] — so call sites never
 * read properties off a hook result during render. Selection state stays in
 * the caller's useState; this only moves focus and calls back.
 */
export function useRovingRadio<T>(
  ids: readonly T[],
  select: (id: T) => void,
): [
  React.RefObject<HTMLDivElement | null>,
  (e: React.KeyboardEvent) => void,
  (id: T, selectedId: T) => 0 | -1,
] {
  const groupRef = useRef<HTMLDivElement>(null);

  const onKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      const el = groupRef.current;
      if (!el) return;
      const items = Array.from(el.querySelectorAll<HTMLElement>('[role="radio"]'));
      if (items.length === 0) return;
      const at = items.indexOf(document.activeElement as HTMLElement);
      const from = at === -1 ? 0 : at;
      let next: number | null = null;
      if (e.key === "ArrowRight" || e.key === "ArrowDown") {
        next = (from + 1) % items.length;
      } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
        next = (from - 1 + items.length) % items.length;
      } else if (e.key === "Home") {
        next = 0;
      } else if (e.key === "End") {
        next = items.length - 1;
      } else {
        return;
      }
      e.preventDefault();
      // DOM order mirrors ids order (same .map), so the nth radio is ids[n].
      const id = ids[next];
      if (id !== undefined) select(id);
      items[next]?.focus();
    },
    [ids, select],
  );

  const tabIndexFor = useCallback(
    (id: T, selectedId: T): 0 | -1 => (id === selectedId ? 0 : -1),
    [],
  );

  return [groupRef, onKeyDown, tabIndexFor];
}
