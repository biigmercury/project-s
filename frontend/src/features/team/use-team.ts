"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { RoleInput } from "@/lib/api/contract";
import { queryKeys } from "@/lib/query-keys";
import { useWorkspace } from "@/lib/session/session-context";
import { toast } from "@/components/ui/toast";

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
    onSuccess: (member) => {
      changed();
      toast(`Invite sent to ${member.email}.`);
    },
  });
}

export function useResendInvite() {
  const { businessId } = useWorkspace();
  return useMutation({ mutationFn: (userId: string) => api.resendInvite(businessId, userId), onSuccess: () => toast("Invite sent again.") });
}

export function useUpdateMember() {
  const { businessId } = useWorkspace();
  const changed = useTeamChanged();
  return useMutation({
    mutationFn: ({ userId, roleId }: { userId: string; roleId: string }) => api.updateMember(businessId, userId, { roleId }),
    onSuccess: (member) => {
      changed();
      toast(`${member.name || member.email} is now ${member.roleName ?? "updated"}.`);
    },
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
      toast("Removed from the team.");
    },
  });
}

export function useSaveRole() {
  const { businessId } = useWorkspace();
  const changed = useTeamChanged();
  return useMutation({
    mutationFn: ({ roleId, input }: { roleId: string | null; input: RoleInput }) =>
      roleId ? api.updateRole(businessId, roleId, input) : api.createRole(businessId, input),
    onSuccess: (role, { roleId }) => {
      changed();
      toast(roleId ? `Role "${role.name}" saved.` : `Role "${role.name}" created.`);
    },
  });
}

export function useDeleteRole() {
  const { businessId } = useWorkspace();
  const changed = useTeamChanged();
  return useMutation({
    mutationFn: (roleId: string) => api.deleteRole(businessId, roleId),
    onSuccess: () => {
      changed();
      toast("Role deleted.");
    },
  });
}
