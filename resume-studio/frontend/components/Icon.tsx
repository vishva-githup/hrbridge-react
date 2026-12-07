"use client";

/**
 * Single icon system for HRBridge, backed by a self-hosted subset of
 * Material Symbols Rounded (see `app/fonts/`). Ligature names render as
 * glyphs; keep `translate="no"` so translators never mangle them.
 *
 * Weight matches the surrounding text (wght 400 at 20px optical size);
 * pass `fill` for solid glyphs (stars, hearts, selected checks).
 *
 * The filled star and heart are drawn as inline SVG instead of ligatures:
 * they are the two glyphs a browser can fall back to plain text for, and a
 * star that renders as the word "star" is worse than no icon at all.
 */
export type IconName =
  | "arrow_forward"
  | "arrow_downward"
  | "arrow_upward"
  | "arrow_back"
  | "north_east"
  | "check"
  | "close"
  | "add"
  | "remove"
  | "star"
  | "favorite"
  | "download"
  | "menu"
  | "diamond"
  | "auto_awesome";

const STAR_PATH =
  "M12 2.6l2.9 5.9 6.5.95-4.7 4.58 1.11 6.47L12 17.45 6.19 20.5l1.11-6.47L2.6 9.45l6.5-.95L12 2.6z";
const HEART_PATH =
  "M12 20.7l-1.35-1.23C5.4 14.74 2.5 12.1 2.5 8.8 2.5 6.1 4.7 4 7.3 4c1.45 0 2.84.68 3.7 1.76A4.87 4.87 0 0 1 14.7 4C17.3 4 19.5 6.1 19.5 8.8c0 3.3-2.9 5.94-8.15 10.67L12 20.7z";

export function Icon({
  name,
  fill = false,
  className = "",
}: {
  name: IconName;
  fill?: boolean;
  className?: string;
}) {
  if (name === "star") {
    return (
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        focusable="false"
        className={`inline-block h-[1.05em] w-[1.05em] align-[-0.16em] ${className}`}
        fill={fill ? "currentColor" : "none"}
        stroke={fill ? "none" : "currentColor"}
        strokeWidth={fill ? 0 : 1.6}
      >
        <path d={STAR_PATH} />
      </svg>
    );
  }
  if (name === "favorite") {
    return (
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        focusable="false"
        className={`inline-block h-[1.05em] w-[1.05em] align-[-0.16em] ${className}`}
        fill={fill ? "currentColor" : "none"}
        stroke={fill ? "none" : "currentColor"}
        strokeWidth={fill ? 0 : 1.6}
      >
        <path d={HEART_PATH} />
      </svg>
    );
  }
  return (
    <span
      aria-hidden="true"
      translate="no"
      className={`sym${fill ? " sym-fill" : ""}${className ? ` ${className}` : ""}`}
    >
      {name}
    </span>
  );
}
