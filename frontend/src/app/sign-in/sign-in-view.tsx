"use client";

import { useEffect, useId, useState, type FormEvent, type ReactNode } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { Eye, EyeOff, FlaskConical, LogIn } from "lucide-react";
import { api, API_MODE } from "@/lib/api";
import { describeError, isApiError } from "@/lib/api/errors";
import { DEMO_PASSWORD } from "@/lib/api/mock/seed";
import { queryKeys } from "@/lib/query-keys";
import { safeCallbackPath } from "@/lib/session/auth-redirect";
import { useLogin } from "@/features/auth/use-auth";
import { Button } from "@/components/ui/button";
import { Field, fieldDescribedBy, inputClass } from "@/components/ui/field";
import { Skeleton } from "@/components/ui/skeleton";
import { BrandMark } from "@/components/shell/brand-mark";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Email + password sign-in (POST /auth/login). The backend sets an httpOnly
 * session cookie; accounts are created by a workspace owner (Team), not here.
 *
 * URL parameters:
 *   callbackUrl  same-origin path to return to (checked by safeCallbackPath)
 *   signedOut=1  shown after signing out
 */
export function SignInView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const callbackPath = safeCallbackPath(searchParams.get("callbackUrl"));
  const signedOut = searchParams.get("signedOut") === "1";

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
  if (firstCheck || session.isSuccess) return <SignInFallback />;

  return (
    <SignInForm
      notice={
        signedOut ? (
          <p role="status" className="rounded-xl bg-surface-3 px-3 py-2.5 text-sm text-ink-muted">
            You&apos;ve signed out.
          </p>
        ) : null
      }
    />
  );
}

function SignInForm({ notice }: { notice: ReactNode }) {
  const ids = { email: useId(), password: useId() };
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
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
          <div className="relative">
            <input
              id={ids.password}
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              value={password}
              onChange={(event) => {
                setPassword(event.target.value);
                setErrors((e) => ({ ...e, password: undefined }));
                login.reset();
              }}
              aria-invalid={errors.password ? true : undefined}
              aria-describedby={fieldDescribedBy(ids.password, { error: errors.password })}
              className={`${inputClass} pr-11`}
              disabled={login.isPending}
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              aria-label={showPassword ? "Hide password" : "Show password"}
              aria-pressed={showPassword}
              className="absolute top-1/2 right-1.5 -translate-y-1/2 rounded-lg p-2 text-ink-muted hover:bg-surface-3 hover:text-ink"
            >
              {showPassword ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
            </button>
          </div>
        </Field>
        {formError ? (
          <p role="alert" className="rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger-text">
            {formError}
          </p>
        ) : null}
        <Button
          type="submit"
          variant="primary"
          className="w-full"
          loading={login.isPending}
          icon={<LogIn className="size-4" aria-hidden />}
        >
          Sign in
        </Button>
        <p className="text-center text-xs text-ink-subtle">
          Forgot your password? Ask your workspace owner to reset it.
        </p>
      </form>

      {API_MODE === "mock" ? (
        <MockNote>
          Demo accounts: <strong>amara@example.com</strong> (owner), <strong>tunde@example.com</strong> (staff) or{" "}
          <strong>chidi@example.com</strong> (owner of the test business). Password: <strong>{DEMO_PASSWORD}</strong>
        </MockNote>
      ) : null}
    </Card>
  );
}

function Card({ children }: { children: ReactNode }) {
  return (
    <div className="w-full max-w-sm space-y-5 rounded-card border border-line bg-surface p-6 shadow-xl sm:p-8">
      <BrandMark className="size-10" />
      {children}
    </div>
  );
}

function CardHeader({ title, description }: { title: string; description: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <h1 className="font-display text-xl font-medium">{title}</h1>
      <p className="text-sm text-ink-muted">{description}</p>
    </div>
  );
}

function MockNote({ children }: { children: ReactNode }) {
  return (
    <div className="flex gap-2 rounded-xl border border-dashed border-line-strong p-3 text-xs text-ink-muted">
      <FlaskConical className="mt-0.5 size-4 shrink-0 text-lime-text" aria-hidden />
      <div>{children}</div>
    </div>
  );
}

export function SignInFallback() {
  return (
    <div role="status" className="w-full max-w-sm">
      <span className="sr-only">Loading…</span>
      <div aria-hidden className="space-y-5 rounded-card border border-line bg-surface p-6 shadow-sm">
        <Skeleton className="size-10 rounded-xl" />
        <div className="space-y-2">
          <Skeleton className="h-6 w-28" />
          <Skeleton className="h-4 w-56" />
        </div>
        <div className="space-y-2">
          <Skeleton className="h-3 w-20" />
          <Skeleton className="h-11 w-full rounded-xl" />
        </div>
        <div className="space-y-2">
          <Skeleton className="h-3 w-20" />
          <Skeleton className="h-11 w-full rounded-xl" />
        </div>
        <Skeleton className="h-11 w-full rounded-full" />
      </div>
    </div>
  );
}
