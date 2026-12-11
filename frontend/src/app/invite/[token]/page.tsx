import { Suspense } from "react";
import type { Metadata } from "next";
import { AuthFallback, AuthPage } from "@/components/auth/auth-card";
import { InviteView } from "./invite-view";

export const metadata: Metadata = { title: "Join your team" };

export default function InvitePage() {
  return (
    <AuthPage>
      {/* Reads the token from the URL, so it renders in the browser behind this boundary. */}
      <Suspense fallback={<AuthFallback />}>
        <InviteView />
      </Suspense>
    </AuthPage>
  );
}
