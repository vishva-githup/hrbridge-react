"use client";

export function Marquee({
  children,
  label,
}: {
  children: React.ReactNode;
  label: string;
}) {
  return (
    <div className="marquee" role="list" aria-label={label}>
      <div className="marquee-track" aria-hidden="false">
        {children}
      </div>
      <div className="marquee-track" aria-hidden="true">
        {children}
      </div>
    </div>
  );
}
