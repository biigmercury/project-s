"use client";

import { useId, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { KeyRound } from "lucide-react";
import { describeError, isApiError } from "@/lib/api/errors";
import { useResetPassword } from "@/features/auth/use-auth";
import { Button } from "@/components/ui/button";
import { Field, fieldDescribedBy } from "@/components/ui/field";
import { AuthCard, AuthHeader, FormError, PASSWORD_HINT, PASSWORD_PATTERN, PasswordInput } from "@/components/auth/auth-card";

/** The page the reset email links to (?token=…). */
export function ResetPasswordView() {
  const router = useRouter();
  const token = useSearchParams().get("token") ?? "";
  const ids = { password: useId(), confirm: useId() };
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [errors, setErrors] = useState<{ password?: string; confirm?: string }>({});
  const reset = useResetPassword();

  if (!token) {
    return (
      <AuthCard>
        <AuthHeader title="This link isn't complete" description="Open the link from the email again, or ask for a new one." />
        <Link href="/forgot-password" className="text-sm font-medium text-ink underline underline-offset-4">
          Send a new link
        </Link>
      </AuthCard>
    );
  }

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const next: typeof errors = {};
    if (!PASSWORD_PATTERN.test(password)) next.password = PASSWORD_HINT;
    if (confirm !== password) next.confirm = "The passwords don't match.";
    setErrors(next);
    if (Object.keys(next).length) return;
    reset.mutate({ token, password }, { onSuccess: () => router.replace("/sign-in?reset=1") });
  };

  const expired = isApiError(reset.error) && reset.error.field?.name === "token";

  return (
    <AuthCard>
      <AuthHeader title="Choose a new password" description="You'll be signed out on your other devices." />
      <form onSubmit={submit} noValidate className="space-y-4">
        <Field id={ids.password} label="New password" hint={PASSWORD_HINT} error={errors.password}>
          <PasswordInput
            id={ids.password}
            autoComplete="new-password"
            autoFocus
            value={password}
            onChange={(e) => {
              setPassword(e.target.value);
              setErrors((x) => ({ ...x, password: undefined }));
            }}
            aria-invalid={errors.password ? true : undefined}
            aria-describedby={fieldDescribedBy(ids.password, { hint: PASSWORD_HINT, error: errors.password })}
            disabled={reset.isPending}
          />
        </Field>
        <Field id={ids.confirm} label="Type it again" error={errors.confirm}>
          <PasswordInput
            id={ids.confirm}
            autoComplete="new-password"
            value={confirm}
            onChange={(e) => {
              setConfirm(e.target.value);
              setErrors((x) => ({ ...x, confirm: undefined }));
            }}
            aria-invalid={errors.confirm ? true : undefined}
            aria-describedby={fieldDescribedBy(ids.confirm, { error: errors.confirm })}
            disabled={reset.isPending}
          />
        </Field>
        <FormError>
          {reset.error ? (
            expired ? (
              <>
                This link has expired.{" "}
                <Link href="/forgot-password" className="font-medium underline">
                  Send a new one
                </Link>
                .
              </>
            ) : (
              describeError(reset.error)
            )
          ) : null}
        </FormError>
        <Button type="submit" variant="primary" className="w-full" loading={reset.isPending} icon={<KeyRound className="size-4" aria-hidden />}>
          Save new password
        </Button>
      </form>
    </AuthCard>
  );
}
