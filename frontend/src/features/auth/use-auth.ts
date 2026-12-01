"use client";

import { useMutation } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { RequestSignInLinkInput } from "@/lib/api/contract";
import { SIGN_IN_PATH } from "@/lib/session/auth-redirect";

export function useRequestSignInLink() {
  return useMutation({
    mutationFn: (input: RequestSignInLinkInput) => api.requestSignInLink(input),
  });
}

/**
 * Signs out, then does a full page load to /sign-in so no cached tenant data
 * stays in memory for whoever uses the device next.
 */
export function useSignOut() {
  return useMutation({
    mutationFn: () => api.signOut(),
    onSuccess: () => {
      window.location.replace(`${SIGN_IN_PATH}?signedOut=1`);
    },
  });
}
