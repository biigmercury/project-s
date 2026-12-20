"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { LoginInput, SignUpInput } from "@/lib/api/contract";
import { queryKeys } from "@/lib/query-keys";
import { SIGN_IN_PATH } from "@/lib/session/auth-redirect";

/** POST /auth/login; the backend sets the session cookie. */
export function useLogin() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: LoginInput) => api.login(input),
    // No session means a sign-in code was emailed: the code step finishes it.
    onSuccess: (session) => {
      if (session) queryClient.setQueryData(queryKeys.session, session);
    },
  });
}

/** The emailed code finishes the sign-in and sets the session cookie. */
export function useVerifyLogin() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { email: string; code: string }) => api.verifyLogin(input),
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

/** Marks the welcome tour as seen on the account, so no device shows it again. */
export function useCompleteTour() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api.completeTour(),
    onSuccess: (session) => queryClient.setQueryData(queryKeys.session, session),
  });
}

/** Signs out your other sessions; this one keeps working. */
export function useChangePassword() {
  return useMutation({
    mutationFn: (input: { currentPassword: string; newPassword: string }) => api.changePassword(input),
  });
}

export function useSignUp() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: SignUpInput) => api.signUp(input),
    onSuccess: (session) => {
      if (session) queryClient.setQueryData(queryKeys.session, session);
    },
  });
}

/** The code from the email signs you in and creates the business. */
export function useVerifyEmail() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { email: string; code: string }) => api.verifyEmail(input),
    onSuccess: (session) => queryClient.setQueryData(queryKeys.session, session),
  });
}

export function useResendCode() {
  return useMutation({ mutationFn: (email: string) => api.resendCode({ email }) });
}

export function useForgotPassword() {
  return useMutation({ mutationFn: (email: string) => api.forgotPassword({ email }) });
}

export function useResetPassword() {
  return useMutation({ mutationFn: (input: { token: string; password: string }) => api.resetPassword(input) });
}

export function useAcceptInvite(token: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { name?: string; password?: string }) => api.acceptInvite(token, input),
    onSuccess: (session) => queryClient.setQueryData(queryKeys.session, session),
  });
}

/** Add account: a new business owned by you. The session is refetched so it appears in the switcher. */
export function useCreateBusiness() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (name: string) => api.createBusiness({ name }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.session }),
  });
}
