import { Suspense } from "react";
import type { Metadata } from "next";
import { LeadRowsSkeleton } from "@/components/leads/lead-grid";
import { DashboardView } from "./dashboard-view";

export const metadata: Metadata = { title: "Leads" };

// Data is fetched client-side behind the session gate in the app shell, so this
// segment can't be part of the prerendered shell; opt out of instant validation.
export const instant = false;

export default function DashboardPage() {
  return (
    // useSearchParams() suspends during prerender, so the view sits behind a boundary.
    <Suspense fallback={<LeadRowsSkeleton />}>
      <DashboardView />
    </Suspense>
  );
}
