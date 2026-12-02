import { Suspense } from "react";
import type { Metadata } from "next";
import { InsightsSkeleton, InsightsView } from "./insights-view";

export const metadata: Metadata = { title: "Insights" };

// Data loads client-side behind the app shell's session gate.
export const instant = false;

export default function InsightsPage() {
  return (
    // useSearchParams() (?range=) suspends during prerender, so the view sits behind a boundary.
    <Suspense fallback={<InsightsSkeleton />}>
      <InsightsView />
    </Suspense>
  );
}
