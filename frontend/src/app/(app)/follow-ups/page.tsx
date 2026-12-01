import { Suspense } from "react";
import type { Metadata } from "next";
import { FollowUpsSkeleton, FollowUpsView } from "./follow-ups-view";

export const metadata: Metadata = { title: "Follow-ups" };

// Same as the dashboard: data loads client-side behind the app shell's session gate.
export const instant = false;

export default function FollowUpsPage() {
  return (
    // useSearchParams() (?who=) suspends during prerender, so the view sits behind a boundary.
    <Suspense fallback={<FollowUpsSkeleton />}>
      <FollowUpsView />
    </Suspense>
  );
}
