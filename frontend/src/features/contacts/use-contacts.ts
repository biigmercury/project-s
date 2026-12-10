"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { ContactQuery, ImportConfirmInput } from "@/lib/api/contract";
import { queryKeys } from "@/lib/query-keys";
import { useWorkspace } from "@/lib/session/session-context";

export function useContacts(query: ContactQuery) {
  const { businessId } = useWorkspace();
  return useQuery({
    queryKey: [...queryKeys.contacts(businessId), "list", query],
    queryFn: () => api.listContacts(businessId, { limit: 100, ...query }),
    placeholderData: keepPreviousData,
  });
}

export function useContactLists() {
  const { businessId } = useWorkspace();
  return useQuery({
    queryKey: queryKeys.contactLists(businessId),
    queryFn: () => api.listContactLists(businessId),
    select: (d) => d.items,
  });
}

function useContactsChanged() {
  const { businessId } = useWorkspace();
  const queryClient = useQueryClient();
  return () => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.contacts(businessId) });
    void queryClient.invalidateQueries({ queryKey: queryKeys.conversations(businessId) });
  };
}

export function useCreateList() {
  const { businessId } = useWorkspace();
  const changed = useContactsChanged();
  return useMutation({ mutationFn: (name: string) => api.createContactList(businessId, { name }), onSuccess: changed });
}

export function useRenameList() {
  const { businessId } = useWorkspace();
  const changed = useContactsChanged();
  return useMutation({
    mutationFn: ({ id, name }: { id: string; name: string }) => api.renameContactList(businessId, id, { name }),
    onSuccess: changed,
  });
}

export function useDeleteList() {
  const { businessId } = useWorkspace();
  const changed = useContactsChanged();
  return useMutation({ mutationFn: (id: string) => api.deleteContactList(businessId, id), onSuccess: changed });
}

export function usePreviewImport() {
  const { businessId } = useWorkspace();
  return useMutation({ mutationFn: (file: File) => api.previewImport(businessId, file) });
}

export function useConfirmImport() {
  const { businessId } = useWorkspace();
  const changed = useContactsChanged();
  return useMutation({ mutationFn: (input: ImportConfirmInput) => api.confirmImport(businessId, input), onSuccess: changed });
}
