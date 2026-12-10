import type { Metadata } from "next";
import { AuthPage } from "@/components/auth/auth-card";
import { ForgotPasswordView } from "./forgot-password-view";

export const metadata: Metadata = { title: "Forgot password" };

export default function ForgotPasswordPage() {
  return (
    <AuthPage>
      <ForgotPasswordView />
    </AuthPage>
  );
}
