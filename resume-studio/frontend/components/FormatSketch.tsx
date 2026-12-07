"use client";

/**
 * Layout sketch for a resume format — a diagram of the structure, not a fake
 * resume. Used only for signed-out visitors; signed-in visitors get the real
 * render of their own resume (see DocPreview).
 */
export function FormatSketch({ layout }: { layout: string }) {
  const bar = "rounded-[3px] bg-[var(--color-line)]";
  const strong = "rounded-[3px] bg-[var(--color-ink)]";
  const lines = (count: number, wide = "w-full") =>
    Array.from({ length: count }).map((_, i) => (
      <span key={i} className={`${bar} ${wide} h-[5px]`} style={{ width: i % 3 === 2 ? "62%" : i % 3 === 1 ? "86%" : "100%" }} />
    ));

  return (
    <div className="h-44 bg-white p-3" aria-hidden="true">
      <div className="flex h-full gap-2">
        {(layout === "sidebar" || layout === "banner") ? (
          <div className="flex w-1/3 flex-col gap-1.5 rounded-lg bg-[var(--color-paper-deep)] p-2">
            <span className={`${strong} h-3 w-3/4`} />
            {lines(5)}
          </div>
        ) : null}
        <div className="flex flex-1 flex-col gap-1.5">
          <span className={`${strong} h-3 w-2/5`} />
          {layout === "grid" ? (
            <div className="grid grid-cols-2 gap-1.5">
              {Array.from({ length: 6 }).map((_, i) => (
                <span key={i} className={`${bar} h-[5px] w-full`} />
              ))}
            </div>
          ) : layout === "columns" ? (
            <div className="grid grid-cols-2 gap-2">
              <div className="flex flex-col gap-1.5">{lines(4)}</div>
              <div className="flex flex-col gap-1.5">{lines(4)}</div>
            </div>
          ) : (
            <div className="flex flex-col gap-1.5">
              {lines(2)}
              <span className={`${strong} h-[6px] w-1/3 mt-1`} />
              {lines(4)}
            </div>
          )}
        </div>
        {layout === "columns" ? (
          <div className="flex w-1/3 flex-col gap-1.5">
            <span className={`${strong} h-[6px] w-1/2`} />
            {lines(5)}
          </div>
        ) : null}
      </div>
    </div>
  );
}
