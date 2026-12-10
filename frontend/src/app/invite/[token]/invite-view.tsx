"use client";

import { useId, useState, type FormEvent } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { LinkIcon, Users } from "lucide-react";
import { api } from "@/lib/api";
import { describeError, isApiError } from "@/lib/api/errors";
import { ACTIVE_BUSINESS_KEY } from "@/lib/session/session-context";
import { useAcceptInvite } from "@/features/auth/use-auth";
import { Button } from "@/components/ui/button";
import { Field, fieldDescribedBy, inputClass } from "@/components/ui/field";
import { AuthCard, AuthFallback, AuthHeader, FormError, PASSWORD_HINT, PASSWORD_PATTERN, PasswordInput } from "@/components/auth/auth-card";

/** The page an invite email links to: set your name and password, then you're in. */
export function InviteView() {
  const { token } = useParams<{ token: string }>();
  const router = useRouter();
  const invite = useQuery({ queryKey: ["invite", token], queryFn: () => api.getInvite(token), retry: false });
  const accept = useAcceptInvite(token);
  const ids = { name: useId(), password: useId() };
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<{ name?: string; password?: string }>({});

  if (invite.isPending) return <AuthFallback />;

  if (invite.isError) {
    const gone = isApiError(invite.error) && invite.error.status === 404;
    return (
      <AuthCard>
        <span className="flex size-11 items-center justify-center rounded-full bg-surface-3 text-ink-muted">
          <LinkIcon className="size-5" aria-hidden />
        </span>
        <AuthHeader
          title={gone ? "This invite link doesn't work any more" : "Couldn't open this invite"}
          description={gone ? "It may have expired or already been used. Ask the business owner to send a new one." : describeError(invite.error)}
        />
        <Link href="/sign-in" className="text-sm font-medium text-ink underline underline-offset-4">
          Go to sign in
        </Link>
      </AuthCard>
    );
  }

  const { businessName, roleName, invitedBy, email, hasAccount } = invite.data;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const next: typeof errors = {};
    if (!hasAccount) {
      if (!name.trim()) next.name = "Enter your name.";
      if (!PASSWORD_PATTERN.test(password)) next.password = PASSWORD_HINT;
    }
    setErrors(next);
    if (Object.keys(next).length) return;
    accept.mutate(hasAccount ? {} : { name: name.trim(), password }, {
      onSuccess: (session) => {
        // Open the business they just joined.
        const joined = session.businesses.find((b) => b.name === businessName);
        if (joined) window.localStorage.setItem(ACTIVE_BUSINESS_KEY, joined.id);
        router.replace("/dashboard");
      },
    });
  };

  return (
    <AuthCard>
      <span className="flex size-11 items-center justify-center rounded-full bg-lime-soft text-lime-text">
        <Users className="size-5" aria-hidden />
      </span>
      <AuthHeader
        title={`Join ${businessName}`}
        description={
          <>
            {invitedBy} invited <strong className="text-ink">{email}</strong> as <strong className="text-ink">{roleName}</strong>.
          </>
        }
      />
      <form onSubmit={submit} noValidate className="space-y-4">
        {hasAccount ? (
          <p className="text-sm text-ink-muted">You already have an account. Join to add {businessName} to your workspaces.</p>
        ) : (
          <>
            <Field id={ids.name} label="Your name" error={errors.name}>
              <input
                id={ids.name}
                autoComplete="name"
                autoFocus
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  setErrors((x) => ({ ...x, name: undefined }));
                }}
                aria-invalid={errors.name ? true : undefined}
                aria-describedby={fieldDescribedBy(ids.name, { error: errors.name })}
                className={inputClass}
                disabled={accept.isPending}
              />
            </Field>
            <Field id={ids.password} label="Choose a password" hint={PASSWORD_HINT} error={errors.password}>
              <PasswordInput
                id={ids.password}
                autoComplete="new-password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  setErrors((x) => ({ ...x, password: undefined }));
                }}
                aria-invalid={errors.password ? true : undefined}
                aria-describedby={fieldDescribedBy(ids.password, { hint: PASSWORD_HINT, error: errors.password })}
                disabled={accept.isPending}
              />
            </Field>
          </>
        )}
        <FormError>{accept.error ? describeError(accept.error) : null}</FormError>
        <Button type="submit" variant="primary" className="w-full" loading={accept.isPending}>
          Join {businessName}
        </Button>
      </form>
    </AuthCard>
  );
}
