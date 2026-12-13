"use client";

import { useState, type ReactNode } from "react";
import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { isApiError } from "@/lib/api/errors";
import { queryKeys } from "@/lib/query-keys";
import { Toaster } from "@/components/ui/toast";
import { ServerWakeNotice } from "@/components/ui/server-wake-notice";
// Loaded on every page so the browser's install event is caught early.
import "@/lib/pwa/install-prompt";

function makeQueryClient() {
  // Any 401 mid-session (expired cookie) re-checks the session; the app shell
  // then sends the user to /sign-in and brings them back afterwards.
  const onError = (error: unknown, queryKey?: readonly unknown[]) => {
    if (!isApiError(error) || error.status !== 401) return;
    // A wrong email or password is also a 401, but it isn't an expired session.
    if (error.code === "INVALID_CREDENTIALS") return;
    if (queryKey?.[0] === queryKeys.session[0]) return; // the session query itself: no loop
    void client.resetQueries({ queryKey: queryKeys.session });
  };

  const client: QueryClient = new QueryClient({
    queryCache: new QueryCache({ onError: (error, query) => onError(error, query.queryKey) }),
    mutationCache: new MutationCache({ onError: (error) => onError(error) }),
    defaultOptions: {
      queries: {
        staleTime: 5_000,
        refetchOnWindowFocus: true,
        retry: (failureCount, error) => {
          // Never retry auth/permission/not-found/validation errors.
          if (isApiError(error) && error.status >= 400 && error.status < 500) return false;
          // Already waited 75 s: show "Try again" rather than waiting minutes more.
          if (isApiError(error) && error.code === "TIMEOUT") return false;
          return failureCount < 2;
        },
      },
      mutations: { retry: false },
    },
  });
  return client;
}

export function Providers({ children }: { children: ReactNode }) {
  const [queryClient] = useState(makeQueryClient);
  return (
    <QueryClientProvider client={queryClient}>
      {children}
      <Toaster />
      <ServerWakeNotice />
    </QueryClientProvider>
  );
}
