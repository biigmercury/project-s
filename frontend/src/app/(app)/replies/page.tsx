import { Suspense } from "react";
import type { Metadata } from "next";
import { RepliesSkeleton, RepliesView } from "./replies-view";

export const metadata: Metadata = { title: "Replies" };

// Data loads client-side behind the app shell's session gate.
export const instant = false;

export default function RepliesPage() {
  return (
    // useSearchParams() (?test=) suspends during prerender, so the view sits behind a boundary.
    <Suspense fallback={<RepliesSkeleton />}>
      <RepliesView />
    </Suspense>
  );
}
