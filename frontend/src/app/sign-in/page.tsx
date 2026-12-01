import { Suspense } from "react";
import type { Metadata } from "next";
import { SignInFallback, SignInView } from "./sign-in-view";

export const metadata: Metadata = { title: "Sign in" };

export default function SignInPage() {
  return (
    <main className="flex min-h-dvh items-center justify-center px-4 py-10">
      {/* SignInView reads ?callbackUrl / ?error, so it renders in the browser behind this boundary. */}
      <Suspense fallback={<SignInFallback />}>
        <SignInView />
      </Suspense>
    </main>
  );
}
