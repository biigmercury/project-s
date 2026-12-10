import type { Metadata } from "next";
import { AuthPage } from "@/components/auth/auth-card";
import { InviteView } from "./invite-view";

export const metadata: Metadata = { title: "Join your team" };

export default function InvitePage() {
  return (
    <AuthPage>
      <InviteView />
    </AuthPage>
  );
}
