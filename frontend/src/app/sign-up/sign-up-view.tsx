"use client";

import { useEffect, useId, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, MailCheck, UserPlus } from "lucide-react";
import { api, API_MODE } from "@/lib/api";
import { describeError, isApiError } from "@/lib/api/errors";
import { MOCK_EMAIL_CODE } from "@/lib/api/mock/mock-v2";
import { useResendCode, useSignUp, useVerifyEmail } from "@/features/auth/use-auth";
import { Button } from "@/components/ui/button";
import { Field, fieldDescribedBy, inputClass } from "@/components/ui/field";
import {
  AuthCard,
  AuthHeader,
  EMAIL_PATTERN,
  FormError,
  GoogleMark,
  MockNote,
  OrDivider,
  PASSWORD_HINT,
  PASSWORD_PATTERN,
  PasswordInput,
} from "@/components/auth/auth-card";

type Fields = { name: string; businessName: string; email: string; password: string };
const RESEND_SECONDS = 60;

/**
 * Sign-up for a new business (PRD v4): details, then the 6-digit code from the
 * email. The code signs you in, creates the business with you as owner, and
 * opens onboarding.
 */
export function SignUpView() {
  const [sentTo, setSentTo] = useState<Fields | null>(null);
  return sentTo ? <VerifyStep account={sentTo} onBack={() => setSentTo(null)} /> : <DetailsStep onSent={setSentTo} />;
}

function DetailsStep({ onSent }: { onSent: (fields: Fields) => void }) {
  const ids = { name: useId(), businessName: useId(), email: useId(), password: useId() };
  const [fields, setFields] = useState<Fields>({ name: "", businessName: "", email: "", password: "" });
  const [errors, setErrors] = useState<Partial<Record<keyof Fields, string>>>({});
  const signUp = useSignUp();
  const router = useRouter();

  const set = (key: keyof Fields) => (value: string) => {
    setFields((f) => ({ ...f, [key]: value }));
    setErrors((e) => ({ ...e, [key]: undefined }));
    signUp.reset();
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const next: typeof errors = {};
    if (!fields.name.trim()) next.name = "Enter your name.";
    if (!fields.businessName.trim()) next.businessName = "Enter your business name.";
    if (!EMAIL_PATTERN.test(fields.email.trim())) next.email = "Enter a valid email address, like name@business.com.";
    if (!PASSWORD_PATTERN.test(fields.password)) next.password = PASSWORD_HINT;
    setErrors(next);
    if (Object.keys(next).length) return;
    const input = { ...fields, name: fields.name.trim(), businessName: fields.businessName.trim(), email: fields.email.trim() };
    // A session means the server skipped the emailed code, so go straight in.
    signUp.mutate(input, { onSuccess: (session) => (session ? router.replace("/onboarding") : onSent(input)) });
  };

  const fieldError = isApiError(signUp.error) ? signUp.error.field : null;
  const errorFor = (key: keyof Fields) => errors[key] ?? (fieldError?.name === key ? fieldError.message : undefined);
  const formError = signUp.error && !fieldError ? describeError(signUp.error) : null;

  const input = (key: keyof Fields, props: { type?: string; autoComplete: string; placeholder?: string }) => (
    <input
      id={ids[key]}
      type={props.type ?? "text"}
      autoComplete={props.autoComplete}
      placeholder={props.placeholder}
      value={fields[key]}
      onChange={(e) => set(key)(e.target.value)}
      aria-invalid={errorFor(key) ? true : undefined}
      aria-describedby={fieldDescribedBy(ids[key], { error: errorFor(key) })}
      className={inputClass}
      disabled={signUp.isPending}
    />
  );

  return (
    <AuthCard>
      <AuthHeader title="Create your account" description="Set up your business on Skillboost. You'll be its owner and can invite your team after." />
      <form onSubmit={submit} noValidate className="space-y-4">
        <Field id={ids.name} label="Your name" error={errorFor("name")}>
          {input("name", { autoComplete: "name" })}
        </Field>
        <Field id={ids.businessName} label="Business name" error={errorFor("businessName")}>
          {input("businessName", { autoComplete: "organization" })}
        </Field>
        <Field id={ids.email} label="Work email" error={errorFor("email")}>
          {input("email", { type: "email", autoComplete: "email", placeholder: "name@business.com" })}
        </Field>
        <Field id={ids.password} label="Password" hint={PASSWORD_HINT} error={errorFor("password")}>
          <PasswordInput
            id={ids.password}
            autoComplete="new-password"
            value={fields.password}
            onChange={(e) => set("password")(e.target.value)}
            aria-invalid={errorFor("password") ? true : undefined}
            aria-describedby={fieldDescribedBy(ids.password, { hint: PASSWORD_HINT, error: errorFor("password") })}
            disabled={signUp.isPending}
          />
        </Field>
        <FormError>{formError}</FormError>
        <Button type="submit" variant="primary" className="w-full" loading={signUp.isPending} icon={<UserPlus className="size-4" aria-hidden />}>
          Create account
        </Button>
      </form>
      <OrDivider />
      <a
        href={api.googleSignInUrl("/onboarding")}
        className="flex h-11 w-full items-center justify-center gap-2 rounded-full border border-line bg-surface text-sm font-medium transition-colors hover:bg-surface-2"
      >
        <GoogleMark />
        Sign up with Google
      </a>
      <p className="text-center text-sm text-ink-muted">
        Already have an account?{" "}
        <Link href="/sign-in" className="font-medium text-ink underline underline-offset-4">
          Sign in
        </Link>
      </p>
    </AuthCard>
  );
}

function VerifyStep({ account, onBack }: { account: Fields; onBack: () => void }) {
  const router = useRouter();
  const codeId = useId();
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [wait, setWait] = useState(RESEND_SECONDS);
  const verify = useVerifyEmail();
  const resend = useResendCode();

  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!/^\d{6}$/.test(code.trim())) {
      setError("Enter the 6-digit code from the email.");
      return;
    }
    verify.mutate({ email: account.email, code: code.trim() }, { onSuccess: () => router.replace("/onboarding") });
  };

  const apiError = verify.error ? (isApiError(verify.error) && verify.error.field ? verify.error.field.message : describeError(verify.error)) : null;

  return (
    <AuthCard>
      <span className="flex size-11 items-center justify-center rounded-full bg-lime-soft text-lime-text">
        <MailCheck className="size-5" aria-hidden />
      </span>
      <AuthHeader
        title="Check your email"
        description={
          <>
            We sent a 6-digit code to <strong className="text-ink">{account.email}</strong>. It expires in 15 minutes.
          </>
        }
      />
      <form onSubmit={submit} noValidate className="space-y-4">
        <Field id={codeId} label="Code" error={error ?? apiError ?? undefined}>
          <input
            id={codeId}
            inputMode="numeric"
            autoComplete="one-time-code"
            autoFocus
            maxLength={6}
            value={code}
            onChange={(e) => {
              setCode(e.target.value.replace(/\D/g, ""));
              setError(undefined);
              verify.reset();
            }}
            aria-invalid={error || apiError ? true : undefined}
            aria-describedby={fieldDescribedBy(codeId, { error: error ?? apiError ?? undefined })}
            className={`${inputClass} text-center font-mono text-lg tracking-[0.5em]`}
            disabled={verify.isPending}
          />
        </Field>
        <Button type="submit" variant="primary" className="w-full" loading={verify.isPending}>
          Verify and continue
        </Button>
      </form>
      <div className="flex items-center justify-between gap-2 text-sm">
        <Button variant="ghost" size="sm" icon={<ArrowLeft className="size-4" aria-hidden />} onClick={onBack}>
          Change email
        </Button>
        <Button
          variant="ghost"
          size="sm"
          disabled={wait > 0}
          loading={resend.isPending}
          onClick={() => resend.mutate(account.email, { onSuccess: () => setWait(RESEND_SECONDS) })}
        >
          {wait > 0 ? `Resend in ${wait}s` : resend.isSuccess ? "Sent again" : "Resend code"}
        </Button>
      </div>
      {resend.error ? <FormError>{describeError(resend.error)}</FormError> : null}
      {API_MODE === "mock" ? (
        <MockNote>
          Mock mode doesn&apos;t send email. The code is <strong>{MOCK_EMAIL_CODE}</strong>.
        </MockNote>
      ) : null}
    </AuthCard>
  );
}
