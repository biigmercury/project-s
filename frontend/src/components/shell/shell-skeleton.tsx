"use client";

import { Suspense, type CSSProperties } from "react";
import { usePathname } from "next/navigation";
import { Skeleton } from "@/components/ui/skeleton";
import { LeadRowsSkeleton } from "@/components/leads/lead-grid";
import { BrandMark } from "./brand-mark";
import { SIDEBAR_WIDTH } from "./sidebar";
import { useSidebarCollapsed } from "./use-sidebar-collapsed";

/**
 * Full-screen placeholder while the session loads: the same frame as the real
 * shell (header, rail, page), with the page's own blocks for the current route,
 * so nothing jumps when the content arrives.
 */
export function ShellSkeleton({ label }: { label: string }) {
  const [collapsed] = useSidebarCollapsed();
  const width = collapsed ? SIDEBAR_WIDTH.collapsed : SIDEBAR_WIDTH.open;
  return (
    <div role="status" aria-live="polite" className="min-h-dvh">
      <span className="sr-only">{label}</span>
      <div aria-hidden>
        <div className="glass-bar sticky top-0 z-20 md:hidden">
          <div className="flex h-14 items-center gap-3 px-4">
            <span className="shrink-0">
              <BrandMark className="size-8" />
            </span>
            <Skeleton className="h-10 w-48 rounded-full" />
            <Skeleton className="ml-auto size-8 rounded-full lg:w-36" />
          </div>
        </div>

        <div
          style={{ width }}
          className="glass fixed top-4 bottom-4 left-4 z-30 hidden flex-col gap-2 rounded-[2rem] p-2.5 md:flex"
        >
          <div className="flex items-center gap-3 p-2">
            <Skeleton className="size-10 shrink-0 rounded-full" />
            {collapsed ? null : <Skeleton className="h-8 flex-1 rounded-xl" />}
          </div>
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <Skeleton
              key={i}
              className={
                collapsed
                  ? "mx-auto size-11 rounded-full"
                  : "h-11 w-full rounded-full"
              }
            />
          ))}
          <Skeleton
            className={
              collapsed
                ? "mx-auto mt-auto size-11 rounded-full"
                : "mt-auto h-14 w-full rounded-[1.4rem]"
            }
          />
        </div>

        <div className="px-4 pt-5 md:pt-8 md:pr-8">
          <div
            className="md:pl-[calc(var(--sk-w)+2rem)]"
            style={{ "--sk-w": width } as CSSProperties}
          >
            {/* The path of a dynamic route (/conversations/[id]) isn't known while prerendering,
              so reading it needs its own Suspense boundary. */}
            <Suspense fallback={<DashboardBlocks />}>
              <RouteBlocks />
            </Suspense>
          </div>
        </div>
      </div>
    </div>
  );
}

function RouteBlocks() {
  const pathname = usePathname();
  if (pathname.startsWith("/conversations/")) return <ConversationBlocks />;
  if (pathname.startsWith("/follow-ups")) return <ListBlocks />;
  if (pathname.startsWith("/insights")) return <InsightsBlocks />;
  if (pathname.startsWith("/settings") || pathname.startsWith("/replies"))
    return <FormBlocks />;
  return <DashboardBlocks />;
}

function TitleBlock() {
  return (
    <div className="space-y-2">
      <Skeleton className="h-7 w-64" />
      <Skeleton className="h-4 w-40" />
    </div>
  );
}

function DashboardBlocks() {
  return (
    <div className="mx-auto max-w-[1600px] space-y-6">
      <TitleBlock />
      <Skeleton className="h-16 w-full rounded-full" />
      <div className="flex gap-2">
        <Skeleton className="h-11 flex-1 rounded-full md:max-w-sm" />
        <Skeleton className="h-11 w-28 rounded-full" />
        <Skeleton className="hidden h-11 w-36 rounded-full md:block" />
      </div>
      <LeadRowsSkeleton />
    </div>
  );
}

function ListBlocks() {
  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <TitleBlock />
      <Skeleton className="h-11 w-72 rounded-full" />
      <div className="space-y-2">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-24 w-full rounded-card" />
        ))}
      </div>
    </div>
  );
}

function ConversationBlocks() {
  return (
    <div className="mx-auto grid max-w-[1600px] gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="space-y-3">
        <div className="flex items-center gap-3">
          <Skeleton className="size-10 rounded-full" />
          <div className="space-y-2">
            <Skeleton className="h-4 w-40" />
            <Skeleton className="h-3 w-28" />
          </div>
        </div>
        <div className="space-y-4 rounded-card border border-line bg-surface p-3">
          <Skeleton className="h-14 w-full rounded-2xl" />
          <Skeleton className="h-11 w-2/3 rounded-2xl" />
          <Skeleton className="ml-auto h-14 w-3/4 rounded-2xl" />
          <Skeleton className="h-10 w-1/2 rounded-2xl" />
          <Skeleton className="ml-auto h-11 w-2/3 rounded-2xl" />
          <Skeleton className="h-11 w-full rounded-2xl" />
        </div>
      </div>
      <Skeleton className="hidden h-[70dvh] rounded-card lg:block" />
    </div>
  );
}

function InsightsBlocks() {
  return (
    <div className="mx-auto max-w-[1600px] space-y-6">
      <TitleBlock />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-28 rounded-card" />
        ))}
      </div>
      <div className="grid gap-3 lg:grid-cols-2">
        <Skeleton className="h-72 rounded-card" />
        <Skeleton className="h-72 rounded-card" />
      </div>
    </div>
  );
}

function FormBlocks() {
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <TitleBlock />
      {[0, 1, 2].map((i) => (
        <div
          key={i}
          className="space-y-3 rounded-card border border-line bg-surface p-5"
        >
          <Skeleton className="h-4 w-32" />
          <Skeleton className="h-11 w-full rounded-xl" />
          <Skeleton className="h-24 w-full rounded-xl" />
        </div>
      ))}
    </div>
  );
}
