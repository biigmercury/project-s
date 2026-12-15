"use client";

import { useEffect, useState } from "react";
import { useIsFetching } from "@tanstack/react-query";
import { LoaderCircle } from "lucide-react";
import { API_MODE } from "@/lib/api";

const SLOW_MS = 6_000;

/**
 * The API runs on a plan that sleeps when idle; the first request after a
 * quiet spell can take up to a minute. Instead of a silent skeleton, say so.
 */
export function ServerWakeNotice() {
  // Only first loads (nothing on screen yet), so background polling never triggers it.
  const busy = useIsFetching({ predicate: (q) => q.state.data === undefined }) > 0;
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    if (!busy) return;
    const timer = setTimeout(() => setSlow(true), SLOW_MS);
    return () => {
      clearTimeout(timer);
      setSlow(false);
    };
  }, [busy]);

  if (API_MODE !== "http" || !slow) return null;
  return (
    <div role="status" className="pointer-events-none fixed inset-x-0 top-16 z-50 flex justify-center px-3">
      <p className="glass flex max-w-sm items-center gap-2 rounded-full px-4 py-2 text-xs">
        <LoaderCircle className="size-4 shrink-0 animate-spin" aria-hidden />
        <span className="shimmer-text">The server is waking up. The first load after a quiet spell can take up to a minute.</span>
      </p>
    </div>
  );
}
