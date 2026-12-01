"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { LoginInput } from "@/lib/api/contract";
import { queryKeys } from "@/lib/query-keys";
import { SIGN_IN_PATH } from "@/lib/session/auth-redirect";

/** POST /auth/login; the backend sets the session cookie. */
export function useLogin() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: LoginInput) => api.login(input),
    onSuccess: (session) => queryClient.setQueryData(queryKeys.session, session),
  });
}

/**
 * Signs out, then does a full page load to /sign-in so no cached tenant data
 * stays in memory for whoever uses the device next.
 */
export function useSignOut() {
  return useMutation({
    mutationFn: () => api.logout(),
    onSuccess: () => {
      window.location.replace(`${SIGN_IN_PATH}?signedOut=1`);
    },
  });
}

export function useUpdateProfile() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { name: string }) => api.updateProfile(input),
    onSuccess: (session) => queryClient.setQueryData(queryKeys.session, session),
  });
}

/** Signs out your other sessions; this one keeps working. */
export function useChangePassword() {
  return useMutation({
    mutationFn: (input: { currentPassword: string; newPassword: string }) => api.changePassword(input),
  });
}
