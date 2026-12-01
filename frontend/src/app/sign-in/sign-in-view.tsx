"use client";

import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, FlaskConical, Mail, MailCheck } from "lucide-react";
import { api, API_MODE } from "@/lib/api";
import { authErrorMessage } from "@/lib/api/auth-client";
import { describeError, isApiError } from "@/lib/api/errors";
import { mockControls } from "@/lib/api/mock/mock-client";
import { queryKeys } from "@/lib/query-keys";
import { safeCallbackPath, SIGN_IN_PATH } from "@/lib/session/auth-redirect";
import { useRequestSignInLink } from "@/features/auth/use-auth";
import { Button } from "@/components/ui/button";
import { Field, fieldDescribedBy, inputClass } from "@/components/ui/field";
import { Skeleton } from "@/components/ui/skeleton";
import { BrandMark } from "@/components/shell/brand-mark";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const RESEND_COOLDOWN_MS = 30_000;

/**
 * Magic-link sign-in (Auth.js Email provider, run by the backend).
 *
 * URL parameters:
 *   callbackUrl  same-origin path to return to (checked by safeCallbackPath)
 *   error        Auth.js error code when the backend redirects here
 *   check=email  Auth.js verifyRequest page: "check your inbox", address unknown
 *   signedOut=1  shown after signing out
 */
export function SignInView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const callbackPath = safeCallbackPath(searchParams.get("callbackUrl"));
  const errorCode = searchParams.get("error");
  const signedOut = searchParams.get("signedOut") === "1";
  const verifyRequest = searchParams.get("check") === "email";

  const session = useQuery({
    queryKey: queryKeys.session,
    queryFn: () => api.getSession(),
    // A refetch of a failed query goes back to "pending"; don't let a window
    // focus swap the form for a spinner and lose what was typed.
    refetchOnWindowFocus: false,
  });
  const [sentTo, setSentTo] = useState<string | null>(null);

  // Already signed in: skip the form.
  useEffect(() => {
    if (session.isSuccess) router.replace(callbackPath);
  }, [session.isSuccess, callbackPath, router]);

  const firstCheck = session.isPending && !session.isFetchedAfterMount;
  if (firstCheck || session.isSuccess) return <SignInFallback />;

  if (sentTo !== null || verifyRequest) {
    return (
      <CheckEmail
        email={sentTo}
        callbackPath={callbackPath}
        onUseDifferentEmail={() => {
          setSentTo(null);
          if (verifyRequest) router.replace(SIGN_IN_PATH);
        }}
      />
    );
  }

  return (
    <SignInForm
      callbackPath={callbackPath}
      notice={
        errorCode ? (
          <p role="alert" className="rounded-xl bg-danger-soft px-3 py-2.5 text-sm text-danger-text">
            {authErrorMessage(errorCode)}
          </p>
        ) : signedOut ? (
          <p role="status" className="rounded-xl bg-surface-3 px-3 py-2.5 text-sm text-ink-muted">
            You&apos;ve signed out.
          </p>
        ) : null
      }
      onSent={setSentTo}
    />
  );
}

function SignInForm({
  callbackPath,
  notice,
  onSent,
}: {
  callbackPath: string;
  notice: ReactNode;
  onSent: (email: string) => void;
}) {
  const emailId = useId();
  const [email, setEmail] = useState("");
  const [fieldError, setFieldError] = useState<string | undefined>();
  const request = useRequestSignInLink();

  async function submit(event: FormEvent) {
    event.preventDefault();
    const value = email.trim();
    if (!EMAIL_PATTERN.test(value)) {
      setFieldError("Enter a valid email address, like name@business.com.");
      return;
    }
    setFieldError(undefined);
    try {
      await request.mutateAsync({ email: value, callbackPath });
      onSent(value);
    } catch (error) {
      if (isApiError(error) && error.fields?.email) setFieldError(error.fields.email);
    }
  }

  const formError =
    request.error && !(isApiError(request.error) && request.error.fields?.email)
      ? describeError(request.error)
      : null;
  const hint = "We'll email you a link that signs you in. No password needed.";

  return (
    <Card>
      <CardHeader title="Sign in" description="Manage your WhatsApp leads and conversations." />
      {notice}
      <form onSubmit={submit} noValidate className="space-y-4">
        <Field id={emailId} label="Work email" error={fieldError} hint={hint}>
          <input
            id={emailId}
            type="email"
            inputMode="email"
            autoComplete="email"
            autoFocus
            value={email}
            onChange={(event) => {
              setEmail(event.target.value);
              setFieldError(undefined);
              request.reset();
            }}
            placeholder="name@business.com"
            aria-invalid={fieldError ? true : undefined}
            aria-describedby={fieldDescribedBy(emailId, { error: fieldError, hint })}
            className={inputClass}
            disabled={request.isPending}
          />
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
          loading={request.isPending}
          icon={<Mail className="size-4" aria-hidden />}
        >
          Email me a sign-in link
        </Button>
      </form>
      {API_MODE === "mock" ? (
        <MockNote>
          Try <b>amara@example.com</b> (Owner of Glow, Staff of Kola), <b>tunde@example.com</b>{" "}
          (Staff) or <b>chidi@example.com</b> (Owner of Kola). Any other email signs in with no
          workspace.
        </MockNote>
      ) : null}
    </Card>
  );
}

function CheckEmail({
  email,
  callbackPath,
  onUseDifferentEmail,
}: {
  /** null when the backend redirected here and we don't know the address. */
  email: string | null;
  callbackPath: string;
  onUseDifferentEmail: () => void;
}) {
  const request = useRequestSignInLink();
  const [cooldown, setCooldown] = useState(true);
  const [resent, setResent] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    timer.current = setTimeout(() => setCooldown(false), RESEND_COOLDOWN_MS);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  async function resend() {
    if (!email) return;
    setResent(false);
    try {
      await request.mutateAsync({ email, callbackPath });
      setResent(true);
      setCooldown(true);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setCooldown(false), RESEND_COOLDOWN_MS);
    } catch {
      // Shown below from request.error.
    }
  }

  function openMockLink() {
    const path = mockControls.openSignInLink();
    // Full page load, like opening the link from an email.
    window.location.replace(path ?? callbackPath);
  }

  return (
    <Card>
      <span className="flex size-12 items-center justify-center rounded-full bg-lime-soft text-lime-text">
        <MailCheck className="size-6" aria-hidden />
      </span>
      <CardHeader
        title="Check your inbox"
        description={
          email ? (
            <>
              We sent a sign-in link to <b className="font-medium break-all text-ink">{email}</b>.
              Open it on this device to sign in. Each link works once.
            </>
          ) : (
            "We sent you a sign-in link. Open it on this device to sign in. Each link works once."
          )
        }
      />
      <p className="text-sm text-ink-muted">Can&apos;t find it? Check your spam or promotions folder.</p>

      {request.error ? (
        <p role="alert" className="rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger-text">
          {describeError(request.error)}
        </p>
      ) : resent ? (
        <p role="status" className="text-sm text-lime-text">
          Sent a new link. Use the newest email.
        </p>
      ) : null}

      <div className="flex flex-wrap gap-2">
        {email ? (
          <Button
            onClick={resend}
            loading={request.isPending}
            disabled={cooldown}
            title={cooldown ? "You can resend in a few seconds" : undefined}
          >
            Resend link
          </Button>
        ) : null}
        <Button variant="ghost" onClick={onUseDifferentEmail} icon={<ArrowLeft className="size-4" aria-hidden />}>
          Use a different email
        </Button>
      </div>

      {API_MODE === "mock" && mockControls.pendingSignInEmail() ? (
        <MockNote>
          <span className="block">No email is sent in mock mode.</span>
          <Button size="sm" variant="primary" className="mt-3" onClick={openMockLink}>
            Open the sign-in link
          </Button>
        </MockNote>
      ) : null}
    </Card>
  );
}

function Card({ children }: { children: ReactNode }) {
  return (
    <div className="w-full max-w-sm space-y-5 rounded-card border border-line bg-surface-2 p-6 shadow-2xl sm:p-8">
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
        <Skeleton className="h-11 w-full rounded-full" />
      </div>
    </div>
  );
}
