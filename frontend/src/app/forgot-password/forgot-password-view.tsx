"use client";

import { useId, useState, type FormEvent } from "react";
import Link from "next/link";
import { ArrowLeft, MailCheck } from "lucide-react";
import { API_MODE } from "@/lib/api";
import { describeError } from "@/lib/api/errors";
import { mockControls } from "@/lib/api/mock/mock-client";
import { useForgotPassword } from "@/features/auth/use-auth";
import { Button } from "@/components/ui/button";
import { Field, fieldDescribedBy, inputClass } from "@/components/ui/field";
import { AuthCard, AuthHeader, EMAIL_PATTERN, FormError, MockNote } from "@/components/auth/auth-card";

/** Emails a reset link. Always says "sent", so it never reveals which emails have accounts. */
export function ForgotPasswordView() {
  const emailId = useId();
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | undefined>();
  const forgot = useForgotPassword();

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!EMAIL_PATTERN.test(email.trim())) {
      setError("Enter a valid email address, like name@business.com.");
      return;
    }
    forgot.mutate(email.trim());
  };

  if (forgot.isSuccess) {
    const mockToken = API_MODE === "mock" ? mockControls.resetTokenFor(email.trim()) : null;
    return (
      <AuthCard>
        <span className="flex size-11 items-center justify-center rounded-full bg-lime-soft text-lime-text">
          <MailCheck className="size-5" aria-hidden />
        </span>
        <AuthHeader
          title="Check your email"
          description={
            <>
              If <strong className="text-ink">{email.trim()}</strong> has an account, we&apos;ve sent a link to choose a new password. It works for 1
              hour.
            </>
          }
        />
        <Link href="/sign-in" className="inline-flex items-center gap-2 text-sm font-medium text-ink underline underline-offset-4">
          <ArrowLeft className="size-4" aria-hidden />
          Back to sign in
        </Link>
        {API_MODE === "mock" ? (
          <MockNote>
            Mock mode doesn&apos;t send email.{" "}
            {mockToken ? (
              <Link href={`/reset-password?token=${encodeURIComponent(mockToken)}`} className="font-medium text-ink underline">
                Open the reset link
              </Link>
            ) : (
              "No demo account has this email."
            )}
          </MockNote>
        ) : null}
      </AuthCard>
    );
  }

  return (
    <AuthCard>
      <AuthHeader title="Forgot your password?" description="Enter your email and we'll send you a link to choose a new one." />
      <form onSubmit={submit} noValidate className="space-y-4">
        <Field id={emailId} label="Email" error={error}>
          <input
            id={emailId}
            type="email"
            inputMode="email"
            autoComplete="username"
            autoFocus
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              setError(undefined);
            }}
            placeholder="name@business.com"
            aria-invalid={error ? true : undefined}
            aria-describedby={fieldDescribedBy(emailId, { error })}
            className={inputClass}
            disabled={forgot.isPending}
          />
        </Field>
        <FormError>{forgot.error ? describeError(forgot.error) : null}</FormError>
        <Button type="submit" variant="primary" className="w-full" loading={forgot.isPending}>
          Send reset link
        </Button>
      </form>
      <Link href="/sign-in" className="inline-flex items-center gap-2 text-sm font-medium text-ink-muted hover:text-ink">
        <ArrowLeft className="size-4" aria-hidden />
        Back to sign in
      </Link>
    </AuthCard>
  );
}
