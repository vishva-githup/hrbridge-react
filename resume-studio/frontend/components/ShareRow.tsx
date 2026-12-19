"use client";

import { useEffect, useState } from "react";

function BrandSvg({ d, className = "" }: { d: string; className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" focusable="false" fill="currentColor" className={`h-4 w-4 shrink-0 ${className}`}>
      <path d={d} />
    </svg>
  );
}

const PATHS = {
  whatsapp:
    "M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 2a8 8 0 1 1-4.1 14.9l-.3-.2-2.9.8.8-2.8-.2-.3A8 8 0 0 1 12 4Zm-3.2 4c-.2 0-.5 0-.7.3-.2.3-.9.9-.9 2.2s.9 2.5 1.1 2.7c.1.2 1.9 3 4.7 4.1 2.3.9 2.8.7 3.3.7.5-.1 1.6-.7 1.8-1.3.2-.6.2-1.2.2-1.3-.1-.1-.3-.2-.6-.3l-2-1c-.3-.1-.5-.2-.7.1l-.9 1.1c-.2.2-.3.2-.6.1a7.6 7.6 0 0 1-2.2-1.4 8.2 8.2 0 0 1-1.5-1.9c-.2-.3 0-.4.1-.6l.5-.6c.1-.2.2-.3.3-.5.1-.2 0-.4 0-.5L9.1 6.3c-.2-.3-.3-.3-.3-.3Z",
  telegram:
    "M21.9 3.3 2.7 10.9c-.8.3-.8 1.4.1 1.6l4.7 1.5 1.8 5.6c.3.8 1.3.9 1.8.2l2.6-2.9 4.9 3.6c.6.4 1.5.1 1.7-.7l3.1-14.1c.2-1-.7-1.7-1.5-1.4ZM8.6 12.2l9.1-6.6c.2-.1.4.1.2.3l-7.5 7-.3 3-1.5-3.7Z",
  x: "M17.8 3h3.1l-6.8 7.8L22 21h-6.3l-4.9-6.4L5.2 21H2.1l7.3-8.3L2 3h6.4l4.4 5.9L17.8 3Zm-1.1 16.1h1.7L7.4 4.8H5.6l11.1 14.3Z",
  linkedin:
    "M20.4 20.4h-3.5v-5.6c0-1.3 0-3-1.9-3s-2.1 1.4-2.1 2.9v5.7H9.4V9h3.4v1.6h.1c.5-.9 1.6-1.9 3.4-1.9 3.6 0 4.2 2.4 4.2 5.4v6.3ZM5.3 7.4a2 2 0 1 1 0-4.1 2 2 0 0 1 0 4.1ZM7.1 20.4H3.6V9h3.5v11.4Z",
  facebook:
    "M13.5 22v-8h2.7l.4-3.2h-3.1V8.7c0-.9.3-1.6 1.6-1.6h1.7V4.2c-.3 0-1.3-.1-2.4-.1-2.4 0-4 1.4-4 4.1v2.6H7.7V14h2.7v8h3.1Z",
  mail:
    "M2 5h20a.5.5 0 0 1 .5.5v13a.5.5 0 0 1-.5.5H2a.5.5 0 0 1-.5-.5v-13A.5.5 0 0 1 2 5Zm1 2.3V18h18V7.3l-9 6.6-9-6.6Zm9 5.2 8.2-6H3.8l8.2 6Z",
  copy: "M8 3h11a1 1 0 0 1 1 1v11h-2V5H8V3ZM5 7h11a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1Zm1 2v9h9V9H6Z",
  share:
    "M14 5V3h7v7h-2V7.4l-8.3 8.3-1.4-1.4L17.6 6H15V5h-1Zm-9 4h2v8h8v-2h2v3a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V10a1 1 0 0 1 1-1Z",
};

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
  const encodedUrl = encodeURIComponent(url);
  const base =
    "group inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-[var(--color-line)] bg-white px-3 py-1.5 text-xs font-semibold text-[var(--color-ink)] transition-colors hover:border-transparent hover:text-white focus-visible:text-white";
  return (
    <div>
      <a href={url} target="_blank" rel="noreferrer" onClick={onDismiss} className="break-all underline underline-offset-2">
        {url}
      </a>
      <div className="mt-1.5 flex flex-wrap items-center gap-1.5" aria-label="Share options">
        <button
          type="button"
          onClick={() => void copy()}
          aria-label={copied ? "Link copied" : "Copy link"}
          className={`${base} hover:bg-[var(--color-ink)] focus-visible:bg-[var(--color-ink)]`}
        >
          <span aria-hidden="true" className="inline-flex text-[var(--color-ink)] group-hover:text-white">
            <BrandSvg d={PATHS.copy} />
          </span>
          {copied ? "Copied ✓" : "Copy"}
        </button>
        <a
          href={`https://wa.me/?text=${text}`}
          target="_blank"
          rel="noreferrer"
          aria-label="Share on WhatsApp"
          className={`${base} hover:bg-[#128C4A] focus-visible:bg-[#128C4A]`}
        >
          <span aria-hidden="true" className="inline-flex text-[#25D366] group-hover:text-white">
            <BrandSvg d={PATHS.whatsapp} />
          </span>
          WhatsApp
        </a>
        <a
          href={`https://t.me/share/url?url=${encodedUrl}&text=${encodeURIComponent(label)}`}
          target="_blank"
          rel="noreferrer"
          aria-label="Share on Telegram"
          className={`${base} hover:bg-[#1A7FAE] focus-visible:bg-[#1A7FAE]`}
        >
          <span aria-hidden="true" className="inline-flex text-[#229ED9] group-hover:text-white">
            <BrandSvg d={PATHS.telegram} />
          </span>
          Telegram
        </a>
        <a
          href={`https://twitter.com/intent/tweet?text=${text}`}
          target="_blank"
          rel="noreferrer"
          aria-label="Share on X"
          className={`${base} hover:bg-black focus-visible:bg-black`}
        >
          <span aria-hidden="true" className="inline-flex text-black group-hover:text-white">
            <BrandSvg d={PATHS.x} />
          </span>
          X
        </a>
        <a
          href={`https://www.linkedin.com/sharing/share-offsite/?url=${encodedUrl}`}
          target="_blank"
          rel="noreferrer"
          aria-label="Share on LinkedIn"
          className={`${base} hover:bg-[#0A66C2] focus-visible:bg-[#0A66C2]`}
        >
          <span aria-hidden="true" className="inline-flex text-[#0A66C2] group-hover:text-white">
            <BrandSvg d={PATHS.linkedin} />
          </span>
          LinkedIn
        </a>
        <a
          href={`https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}`}
          target="_blank"
          rel="noreferrer"
          aria-label="Share on Facebook"
          className={`${base} hover:bg-[#0B5AC7] focus-visible:bg-[#0B5AC7]`}
        >
          <span aria-hidden="true" className="inline-flex text-[#1877F2] group-hover:text-white">
            <BrandSvg d={PATHS.facebook} />
          </span>
          Facebook
        </a>
        <a
          href={`mailto:?subject=${encodeURIComponent(label)}&body=${encodedUrl}`}
          aria-label="Share by email"
          className={`${base} hover:bg-[#045cb4] focus-visible:bg-[#045cb4]`}
        >
          <span aria-hidden="true" className="inline-flex text-[#046bd2] group-hover:text-white">
            <BrandSvg d={PATHS.mail} />
          </span>
          Email
        </a>
        {canNativeShare ? (
          <button
            type="button"
            onClick={() => void nativeShare()}
            aria-label="More share options"
            className={`${base} hover:bg-[var(--color-ink)] focus-visible:bg-[var(--color-ink)]`}
          >
            <span aria-hidden="true" className="inline-flex text-[var(--color-ink)] group-hover:text-white">
              <BrandSvg d={PATHS.share} />
            </span>
            More…
          </button>
        ) : null}
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss share link"
          className="inline-flex min-h-[44px] items-center px-2 text-xs font-semibold text-[var(--color-muted)] underline underline-offset-2"
        >
          Dismiss
        </button>
      </div>
    </div>
  );
}
