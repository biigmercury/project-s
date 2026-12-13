"use client";

import { useSyncExternalStore } from "react";
import Link from "next/link";
import { ArrowRight, Rocket, X } from "lucide-react";
import { useWorkspace } from "@/lib/session/session-context";
import { useWhatsApp } from "@/features/settings/use-settings";
import { useSync } from "@/features/sync/use-sync";
import { useReplies } from "@/features/replies/use-replies";
import { useMembers } from "@/features/leads/use-leads";

const key = (businessId: string) => `sb:setup-banner-hidden:${businessId}`;
const listeners = new Set<() => void>();
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
function readHidden(businessId: string): boolean {
  try {
    return localStorage.getItem(key(businessId)) === "1";
  } catch {
    return false;
  }
}

/**
 * Dashboard nudge for whoever runs setup (members:manage): shows how many of
 * the four required onboarding steps are done and links to the checklist.
 * Goes away once they're all done, or when hidden for this business.
 */
export function SetupBanner() {
  const { businessId, can } = useWorkspace();
  const hidden = useSyncExternalStore(subscribe, () => readHidden(businessId), () => true);
  const allowed = can("members:manage");
  const wa = useWhatsApp();
  const sync = useSync();
  const replies = useReplies();
  const members = useMembers();

  if (!allowed || hidden) return null;
  const steps = [
    wa.data ? wa.data.status === "CONNECTED" : null,
    sync.data ? sync.data.status === "DONE" : null,
    replies.data ? replies.data.length > 0 : null,
    members.data ? members.data.length > 1 : null,
  ];
  // Wait until every step is known, so the banner doesn't flash in and out.
  if (steps.some((s) => s === null)) return null;
  const done = steps.filter(Boolean).length;
  if (done === steps.length) return null;

  return (
    <div className="flex items-center gap-4 rounded-3xl bg-lime-soft px-5 py-4">
      <Rocket className="hidden size-5 shrink-0 text-lime-text sm:block" aria-hidden />
      <div className="min-w-0 flex-1 space-y-2">
        <p className="text-sm font-medium">
          Finish setting up: {done} of {steps.length} done
        </p>
        <div className="h-1.5 max-w-xs overflow-hidden rounded-full bg-surface-3" role="progressbar" aria-valuenow={done} aria-valuemin={0} aria-valuemax={steps.length} aria-label="Setup progress">
          <div className="h-full rounded-full bg-lime" style={{ width: `${(done / steps.length) * 100}%` }} />
        </div>
      </div>
      <Link href="/onboarding" className="inline-flex shrink-0 items-center gap-1.5 text-sm font-medium underline-offset-4 hover:underline">
        Continue
        <ArrowRight className="size-4" aria-hidden />
      </Link>
      <button
        type="button"
        aria-label="Hide setup reminder"
        onClick={() => {
          try {
            localStorage.setItem(key(businessId), "1");
          } catch {}
          listeners.forEach((l) => l());
        }}
        className="shrink-0 rounded-full p-1.5 text-ink-muted hover:bg-surface-3 hover:text-ink"
      >
        <X className="size-4" aria-hidden />
      </button>
    </div>
  );
}
