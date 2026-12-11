import type { Metadata } from "next";
import { AuthPage } from "@/components/auth/auth-card";
import { SignUpView } from "./sign-up-view";

export const metadata: Metadata = { title: "Create an account" };

export default function SignUpPage() {
  return (
    <AuthPage>
      <SignUpView />
    </AuthPage>
  );
}
