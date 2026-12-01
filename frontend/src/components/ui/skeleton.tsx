import { cn } from "@/lib/cn";

/** Placeholder block with a soft shimmer (still under reduced motion: animations are cut globally). */
export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cn("skeleton rounded-lg", className)} />;
}
