"use client";

import { createContext, use, useCallback, useMemo, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { CurrentUser, Membership, Role } from "@/lib/api/types";
import { queryKeys } from "@/lib/query-keys";
import { useLocalStorage } from "@/lib/use-local-storage";
import { roleCan, type Permission } from "./permissions";

/**
 * Session + active workspace.
 *
 * Today the session comes from `api.getSession()` (mock or GET /api/me).
 * When Auth.js is wired in, only this provider changes: screens keep using
 * `useCurrentUser()` and `useWorkspace()`.
 */

interface Workspace {
  businessId: string;
  businessName: string;
  role: Role;
}

interface SessionContextValue {
  user: CurrentUser;
  memberships: Membership[];
  workspace: Workspace;
  setActiveBusiness: (businessId: string) => void;
  can: (permission: Permission) => boolean;
}

const SessionContext = createContext<SessionContextValue | null>(null);

export const ACTIVE_BUSINESS_KEY = "aba.activeBusinessId";

export type SessionState =
  | { status: "loading" }
  | { status: "error"; error: unknown; retry: () => void }
  | { status: "no-workspace"; user: CurrentUser }
  | { status: "ready"; value: SessionContextValue };

export function useSessionState(): SessionState {
  const queryClient = useQueryClient();
  const session = useQuery({ queryKey: queryKeys.session, queryFn: () => api.getSession() });
  const [storedBusinessId, setStoredBusinessId] = useLocalStorage(ACTIVE_BUSINESS_KEY);

  const setActiveBusiness = useCallback(
    (businessId: string) => {
      setStoredBusinessId(businessId);
      // Drop cached data from the previous tenant entirely.
      queryClient.removeQueries({ queryKey: ["biz"] });
    },
    [queryClient, setStoredBusinessId],
  );

  return useMemo((): SessionState => {
    if (session.isPending) return { status: "loading" };
    if (session.isError) {
      return { status: "error", error: session.error, retry: () => void session.refetch() };
    }
    const { user, memberships } = session.data;
    const active =
      memberships.find((m) => m.businessId === storedBusinessId) ?? memberships[0] ?? null;
    if (!active) return { status: "no-workspace", user };

    const workspace: Workspace = {
      businessId: active.businessId,
      businessName: active.businessName,
      role: active.role,
    };
    return {
      status: "ready",
      value: {
        user,
        memberships,
        workspace,
        setActiveBusiness,
        can: (permission) => roleCan(workspace.role, permission),
      },
    };
  }, [session, storedBusinessId, setActiveBusiness]);
}

export function SessionProvider({
  value,
  children,
}: {
  value: SessionContextValue;
  children: ReactNode;
}) {
  return <SessionContext value={value}>{children}</SessionContext>;
}

function useSessionContext(): SessionContextValue {
  const value = use(SessionContext);
  if (!value) throw new Error("useSession hooks must be used inside <SessionProvider>");
  return value;
}

export function useCurrentUser(): CurrentUser {
  return useSessionContext().user;
}

export function useWorkspace() {
  const { workspace, memberships, setActiveBusiness, can } = useSessionContext();
  return { ...workspace, memberships, setActiveBusiness, can };
}
