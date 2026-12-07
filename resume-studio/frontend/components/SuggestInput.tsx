"use client";

import { useId, useMemo } from "react";

import { getMemory, rememberValue, type MemoryKind } from "@/lib/api";

/**
 * Text input with previously-typed values as dropdown options. The memory
 * is built from every resume the user edits, so new resumes start with
 * familiar titles, companies, schools and skills one click away.
 */
export function SuggestInput({
  value,
  onChange,
  kind,
  placeholder,
  className,
  ariaLabel,
}: {
  value: string;
  onChange: (next: string) => void;
  kind: MemoryKind;
  placeholder?: string;
  className?: string;
  ariaLabel?: string;
}) {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const options = useMemo(() => getMemory(kind).filter((v) => v.toLowerCase() !== value.trim().toLowerCase()), [kind, value]);
  return (
    <>
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onBlur={() => {
          if (value.trim()) rememberValue(kind, value);
        }}
        placeholder={placeholder}
        aria-label={ariaLabel}
        list={options.length > 0 ? `memory-${id}` : undefined}
        autoComplete="off"
        className={className}
      />
      {options.length > 0 ? (
        <datalist id={`memory-${id}`}>
          {options.map((option) => (
            <option key={option} value={option} />
          ))}
        </datalist>
      ) : null}
    </>
  );
}
