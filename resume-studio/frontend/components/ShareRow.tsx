"use client";

import { useEffect, useState } from "react";

/**
 * One share row used everywhere a link is handed over: the link itself,
 * Copy (with in-place confirmation), WhatsApp, Email, and the OS share
 * sheet where the browser offers one. Opening the link or hitting
 * Dismiss hands back to onDismiss — a viewed link must not linger.
 */
export function ShareRow({
  url,
  label,
  onDismiss,
}: {
  url: string;
  label: string;
  onDismiss: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const [canNativeShare, setCanNativeShare] = useState(false);
  // Capability probe, not render logic: read once after mount.
  useEffect(() => {
    const id = requestAnimationFrame(() => {
      setCanNativeShare(typeof navigator !== "undefined" && "share" in navigator);
    });
    return () => cancelAnimationFrame(id);
  }, []);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      /* clipboard unavailable — the link itself stays selectable */
    }
  };

  const nativeShare = async () => {
    try {
      await (navigator as Navigator & { share: (d: { title: string; text: string; url: string }) => Promise<void> }).share({
        title: label,
        text: label,
        url,
      });
      onDismiss();
    } catch {
      /* dismissed the sheet — stay exactly where we are */
    }
  };

  const text = encodeURIComponent(`${label} ${url}`);
  return (
    <div>
      <a href={url} target="_blank" rel="noreferrer" onClick={onDismiss} className="break-all underline underline-offset-2">
        {url}
      </a>
      <div className="mt-1.5 flex flex-wrap items-center gap-1.5" aria-label="Share options">
        <button type="button" onClick={() => void copy()} className="rounded-full border border-[var(--color-line)] bg-white px-3 py-1 text-xs font-semibold transition-colors hover:bg-[var(--color-paper)]">
          {copied ? "Copied ✓" : "Copy"}
        </button>
        <a
          href={`https://wa.me/?text=${text}`}
          target="_blank"
          rel="noreferrer"
          className="rounded-full border border-[var(--color-line)] bg-white px-3 py-1 text-xs font-semibold transition-colors hover:bg-[var(--color-paper)]"
        >
          WhatsApp
        </a>
        <a
          href={`mailto:?subject=${encodeURIComponent(label)}&body=${encodeURIComponent(url)}`}
          className="rounded-full border border-[var(--color-line)] bg-white px-3 py-1 text-xs font-semibold transition-colors hover:bg-[var(--color-paper)]"
        >
          Email
        </a>
        {canNativeShare ? (
          <button
            type="button"
            onClick={() => void nativeShare()}
            className="rounded-full border border-[var(--color-line)] bg-white px-3 py-1 text-xs font-semibold transition-colors hover:bg-[var(--color-paper)]"
          >
            More…
          </button>
        ) : null}
        <button type="button" onClick={onDismiss} aria-label="Dismiss share link" className="px-1 text-xs font-semibold text-[var(--color-muted)] underline underline-offset-2">
          Dismiss
        </button>
      </div>
    </div>
  );
}
