import { useEffect, useState } from "react";

const full = (t: number) => new Date(t * 1000).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

function ago(t: number, now: number) {
  const s = Math.max(0, Math.round(now - t));
  if (s < 45) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return new Date(t * 1000).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

/** "3 min ago" for recent bids, a date and time for older ones; the exact time is on hover. */
export function TimeAgo({ at, className }: { at: number; className?: string }) {
  const [now, setNow] = useState(() => Date.now() / 1000);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now() / 1000), 30_000);
    return () => clearInterval(timer);
  }, []);
  return (
    <time className={className} dateTime={new Date(at * 1000).toISOString()} title={full(at)}>
      {ago(at, now)}
    </time>
  );
}
