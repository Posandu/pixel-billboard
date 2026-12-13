import type { ReactNode } from "react";

/** An outbound link that degrades to plain text when there's nowhere to link to. */
export function Ext({ href, children, className }: { href: string | null; children: ReactNode; className?: string }) {
  if (!href) return <span className={className}>{children}</span>;
  return (
    <a className={`ext ${className ?? ""}`} href={href} target="_blank" rel="noreferrer">
      {children}
      <svg aria-hidden="true" viewBox="0 0 12 12" width="10" height="10"><path d="M4 2h6v6M10 2 3 9" fill="none" stroke="currentColor" strokeWidth="1.4" /></svg>
    </a>
  );
}
