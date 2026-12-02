"use client";

import { formatFull, formatWaiting } from "@/lib/format";
import { useNow } from "@/lib/use-now";

/** Live "Waiting 14 min" label, counted from when auto-reply handed off. */
export function WaitingFor({
  since,
  prefix = "Waiting",
  className,
}: {
  since: string;
  prefix?: string;
  className?: string;
}) {
  const now = useNow();
  return (
    <time dateTime={since} title={`Since ${formatFull(since)}`} className={className}>
      {prefix} {formatWaiting(since, now)}
    </time>
  );
}
