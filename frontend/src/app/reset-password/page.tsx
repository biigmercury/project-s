import { Suspense } from "react";
import type { Metadata } from "next";
import { AuthFallback, AuthPage } from "@/components/auth/auth-card";
import { ResetPasswordView } from "./reset-password-view";

export const metadata: Metadata = { title: "Choose a new password" };

export default function ResetPasswordPage() {
  return (
    <AuthPage>
      {/* Reads ?token from the email link, so it renders in the browser behind this boundary. */}
      <Suspense fallback={<AuthFallback />}>
        <ResetPasswordView />
      </Suspense>
    </AuthPage>
  );
}
