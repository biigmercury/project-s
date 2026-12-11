"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { RoleInput } from "@/lib/api/contract";
import { queryKeys } from "@/lib/query-keys";
import { useWorkspace } from "@/lib/session/session-context";

export function useRoles() {
  const { businessId } = useWorkspace();
  return useQuery({
    queryKey: queryKeys.roles(businessId),
    queryFn: () => api.listRoles(businessId),
    select: (data) => data.items,
  });
}

/** Team changes can change your own session (role, permissions), so refresh it too. */
function useTeamChanged() {
  const { businessId } = useWorkspace();
  const queryClient = useQueryClient();
  return () => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.members(businessId) });
    void queryClient.invalidateQueries({ queryKey: queryKeys.roles(businessId) });
    void queryClient.invalidateQueries({ queryKey: queryKeys.session });
  };
}

export function useInviteMember() {
  const { businessId } = useWorkspace();
  const changed = useTeamChanged();
  return useMutation({
    mutationFn: (input: { email: string; roleId: string }) => api.inviteMember(businessId, input),
    onSuccess: changed,
  });
}

export function useResendInvite() {
  const { businessId } = useWorkspace();
  return useMutation({ mutationFn: (userId: string) => api.resendInvite(businessId, userId) });
}

export function useUpdateMember() {
  const { businessId } = useWorkspace();
  const changed = useTeamChanged();
  return useMutation({
    mutationFn: ({ userId, roleId }: { userId: string; roleId: string }) => api.updateMember(businessId, userId, { roleId }),
    onSuccess: changed,
  });
}

export function useRemoveMember() {
  const { businessId } = useWorkspace();
  const changed = useTeamChanged();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (userId: string) => api.removeMember(businessId, userId),
    onSuccess: () => {
      changed();
      void queryClient.invalidateQueries({ queryKey: queryKeys.conversations(businessId) });
    },
  });
}

export function useSaveRole() {
  const { businessId } = useWorkspace();
  const changed = useTeamChanged();
  return useMutation({
    mutationFn: ({ roleId, input }: { roleId: string | null; input: RoleInput }) =>
      roleId ? api.updateRole(businessId, roleId, input) : api.createRole(businessId, input),
    onSuccess: changed,
  });
}

export function useDeleteRole() {
  const { businessId } = useWorkspace();
  const changed = useTeamChanged();
  return useMutation({ mutationFn: (roleId: string) => api.deleteRole(businessId, roleId), onSuccess: changed });
}
