"use client";

import { useId } from "react";
import { useRouter } from "next/navigation";
import { Building2, ChevronDown } from "lucide-react";
import { useWorkspace } from "@/lib/session/session-context";
import { ROLE_LABEL } from "@/lib/session/permissions";

/**
 * Lists only workspaces the user is a member of (FR-02). Switching drops the
 * previous tenant's cached data and returns to the dashboard, so a conversation
 * from the old workspace is never left on screen.
 */
export function WorkspaceSwitcher() {
  const { businessId, businessName, role, memberships, setActiveBusiness } = useWorkspace();
  const router = useRouter();
  const id = useId();

  if (memberships.length <= 1) {
    return (
      <div className="flex min-w-0 items-center gap-2">
        <Building2 className="size-4 shrink-0 text-ink-subtle" aria-hidden />
        <span className="truncate font-medium">{businessName}</span>
        <RoleChip role={ROLE_LABEL[role]} />
      </div>
    );
  }

  return (
    <div className="flex min-w-0 items-center gap-2">
      <label htmlFor={id} className="sr-only">
        Workspace
      </label>
      <div className="relative min-w-0">
        <Building2
          className="pointer-events-none absolute top-1/2 left-3 z-10 size-4 -translate-y-1/2 text-ink-muted"
          aria-hidden
        />
        <select
          id={id}
          value={businessId}
          onChange={(event) => {
            setActiveBusiness(event.target.value);
            router.push("/dashboard");
          }}
          className="glass h-10 w-full max-w-[60vw] min-w-0 cursor-pointer appearance-none truncate rounded-full pr-9 pl-9 text-sm font-medium text-ink sm:max-w-xs"
        >
          {memberships.map((m) => (
            <option key={m.businessId} value={m.businessId}>
              {m.businessName}
            </option>
          ))}
        </select>
        <ChevronDown
          className="pointer-events-none absolute top-1/2 right-3 z-10 size-4 -translate-y-1/2 text-ink-muted"
          aria-hidden
        />
      </div>
      <RoleChip role={ROLE_LABEL[role]} />
    </div>
  );
}

function RoleChip({ role }: { role: string }) {
  return (
    <span className="hidden shrink-0 rounded-full bg-surface-3 px-2.5 py-1 text-xs font-medium text-ink-muted sm:inline">
      <span className="sr-only">Your role: </span>
      {role}
    </span>
  );
}
