"use client";

import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { LogIn } from "lucide-react";
import { api, API_MODE } from "@/lib/api";
import { describeError, isApiError } from "@/lib/api/errors";
import { DEMO_PASSWORD } from "@/lib/api/mock/seed";
import { queryKeys } from "@/lib/query-keys";
import { safeCallbackPath } from "@/lib/session/auth-redirect";
import { useLogin } from "@/features/auth/use-auth";
import { Button } from "@/components/ui/button";
import { Field, fieldDescribedBy, inputClass } from "@/components/ui/field";
import {
  AuthCard as Card,
  AuthFallback,
  AuthHeader as CardHeader,
  EMAIL_PATTERN,
  FormError,
  FormNotice,
  GoogleMark,
  MockNote,
  OrDivider,
  PasswordInput,
} from "@/components/auth/auth-card";

/**
 * Email + password or Google sign-in. The backend sets an httpOnly session
 * cookie. New businesses sign up at /sign-up; teammates join from an invite.
 *
 * URL parameters:
 *   callbackUrl  same-origin path to return to (checked by safeCallbackPath)
 *   signedOut=1  shown after signing out
 *   reset=1      shown after a password reset
 *   mockGoogle=1 mock mode only: the Google button signs in as the demo owner
 */
export function SignInView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const callbackPath = safeCallbackPath(searchParams.get("callbackUrl"));
  const signedOut = searchParams.get("signedOut") === "1";
  const reset = searchParams.get("reset") === "1";
  const mockGoogle = API_MODE === "mock" && searchParams.get("mockGoogle") === "1";
  const login = useLogin();
  const startedGoogle = useRef(false);

  // Mock mode has no Google: pretend the demo owner signed in with it.
  useEffect(() => {
    if (!mockGoogle || startedGoogle.current) return;
    startedGoogle.current = true;
    login.mutate({ email: "amara@example.com", password: DEMO_PASSWORD });
  }, [mockGoogle, login]);

  const session = useQuery({
    queryKey: queryKeys.session,
    queryFn: () => api.getSession(),
    // A refetch of a failed query goes back to "pending"; don't let a window
    // focus swap the form for a skeleton and lose what was typed.
    refetchOnWindowFocus: false,
    retry: false,
  });

  // Already signed in (or just signed in): go where the user was heading.
  useEffect(() => {
    if (session.isSuccess) router.replace(callbackPath);
  }, [session.isSuccess, callbackPath, router]);

  const firstCheck = session.isPending && !session.isFetchedAfterMount;
  if (firstCheck || session.isSuccess || mockGoogle) return <SignInFallback />;

  return (
    <SignInForm
      callbackPath={callbackPath}
      notice={
        signedOut ? (
          <FormNotice>You&apos;ve signed out.</FormNotice>
        ) : reset ? (
          <FormNotice>Your password is changed. Sign in with the new one.</FormNotice>
        ) : searchParams.get("error") === "google" ? (
          <FormError>Google sign-in didn&apos;t finish. Try again, or use your email and password.</FormError>
        ) : null
      }
    />
  );
}

function SignInForm({ notice, callbackPath }: { notice: ReactNode; callbackPath: string }) {
  const ids = { email: useId(), password: useId() };
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({});
  const login = useLogin();

  async function submit(event: FormEvent) {
    event.preventDefault();
    const next: typeof errors = {};
    if (!EMAIL_PATTERN.test(email.trim())) next.email = "Enter a valid email address, like name@business.com.";
    if (!password) next.password = "Enter your password.";
    setErrors(next);
    if (Object.keys(next).length) return;
    login.mutate({ email: email.trim(), password });
  }

  // Wrong email or password, rate limits and network errors show above the button.
  const formError = login.error
    ? isApiError(login.error) && login.error.code === "RATE_LIMITED"
      ? login.error.message || "Too many sign-in attempts. Try again in 15 minutes."
      : describeError(login.error)
    : null;

  return (
    <Card>
      <CardHeader title="Sign in" description="Manage your WhatsApp leads, conversations and replies." />
      {notice}
      <form onSubmit={submit} noValidate className="space-y-4">
        <Field id={ids.email} label="Email" error={errors.email}>
          <input
            id={ids.email}
            type="email"
            inputMode="email"
            autoComplete="username"
            autoFocus
            value={email}
            onChange={(event) => {
              setEmail(event.target.value);
              setErrors((e) => ({ ...e, email: undefined }));
              login.reset();
            }}
            placeholder="name@business.com"
            aria-invalid={errors.email ? true : undefined}
            aria-describedby={fieldDescribedBy(ids.email, { error: errors.email })}
            className={inputClass}
            disabled={login.isPending}
          />
        </Field>
        <Field id={ids.password} label="Password" error={errors.password}>
          <PasswordInput
            id={ids.password}
            autoComplete="current-password"
            value={password}
            onChange={(event) => {
              setPassword(event.target.value);
              setErrors((e) => ({ ...e, password: undefined }));
              login.reset();
            }}
            aria-invalid={errors.password ? true : undefined}
            aria-describedby={fieldDescribedBy(ids.password, { error: errors.password })}
            disabled={login.isPending}
          />
        </Field>
        <div className="-mt-1 text-right">
          <Link href="/forgot-password" className="text-xs font-medium text-ink-muted underline-offset-4 hover:text-ink hover:underline">
            Forgot password?
          </Link>
        </div>
        <FormError>{formError}</FormError>
        <Button
          type="submit"
          variant="primary"
          className="w-full"
          loading={login.isPending}
          icon={<LogIn className="size-4" aria-hidden />}
        >
          Sign in
        </Button>
      </form>

      <OrDivider />
      <a
        href={api.googleSignInUrl(callbackPath)}
        className="flex h-11 w-full items-center justify-center gap-2 rounded-full border border-line bg-surface text-sm font-medium transition-colors hover:bg-surface-2"
      >
        <GoogleMark />
        Continue with Google
      </a>
      <p className="text-center text-sm text-ink-muted">
        New to Skillboost?{" "}
        <Link href="/sign-up" className="font-medium text-ink underline underline-offset-4">
          Create an account
        </Link>
      </p>

      {API_MODE === "mock" ? (
        <MockNote>
          Demo accounts: <strong>amara@example.com</strong> (owner), <strong>ngozi@example.com</strong> (manager),{" "}
          <strong>tunde@example.com</strong> (staff), <strong>bisi@example.com</strong> (custom role) or{" "}
          <strong>chidi@example.com</strong> (owner of the test business). Password: <strong>{DEMO_PASSWORD}</strong>
        </MockNote>
      ) : null}
    </Card>
  );
}

export const SignInFallback = AuthFallback;
