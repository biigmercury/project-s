"use client";

import { useRef, useState, type InputHTMLAttributes, type ReactNode } from "react";
import { Eye, EyeOff, FlaskConical } from "lucide-react";
import { inputClass } from "@/components/ui/field";
import { Skeleton } from "@/components/ui/skeleton";
import { BrandMark } from "@/components/shell/brand-mark";
import { useShakeFormFields } from "@/components/ui/motion";

/** The card every signed-out screen uses: sign in, sign up, reset, invite. */
export function AuthCard({ children }: { children: ReactNode }) {
  return (
    <div className="w-full max-w-sm space-y-5 rounded-card border border-line bg-surface p-6 shadow-xl sm:p-8">
      <BrandMark className="size-10" />
      {children}
    </div>
  );
}

export function AuthHeader({ title, description }: { title: string; description?: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <h1 className="font-display text-xl font-medium">{title}</h1>
      {description ? <p className="text-sm text-ink-muted">{description}</p> : null}
    </div>
  );
}

/** Mock-mode hints (demo accounts, the email code). Never shown against the real API. */
export function MockNote({ children }: { children: ReactNode }) {
  return (
    <div className="flex gap-2 rounded-xl border border-dashed border-line-strong p-3 text-xs text-ink-muted">
      <FlaskConical className="mt-0.5 size-4 shrink-0 text-lime-text" aria-hidden />
      <div className="min-w-0 break-words">{children}</div>
    </div>
  );
}

export function FormError({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLParagraphElement>(null);
  // The form's input boxes shake; the message stays still under them.
  useShakeFormFields(ref, children);
  if (!children) return null;
  return (
    <p ref={ref} role="alert" className="rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger-text">
      {children}
    </p>
  );
}

export function FormNotice({ children }: { children: ReactNode }) {
  return (
    <p role="status" className="rounded-xl bg-surface-3 px-3 py-2.5 text-sm text-ink-muted">
      {children}
    </p>
  );
}

/** Password input with a show/hide toggle. */
export function PasswordInput(props: Omit<InputHTMLAttributes<HTMLInputElement>, "type">) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <input {...props} type={show ? "text" : "password"} className={`${inputClass} pr-11`} />
      <button
        type="button"
        onClick={() => setShow((v) => !v)}
        aria-label={show ? "Hide password" : "Show password"}
        aria-pressed={show}
        className="absolute top-1/2 right-1.5 -translate-y-1/2 rounded-lg p-2 text-ink-muted hover:bg-surface-3 hover:text-ink"
      >
        {show ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
      </button>
    </div>
  );
}

export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const PASSWORD_PATTERN = /^(?=.*[A-Za-z])(?=.*\d).{8,200}$/;
export const PASSWORD_HINT = "At least 8 characters, with letters and numbers.";

export function AuthFallback() {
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

/** Centres a signed-out screen. */
export function AuthPage({ children }: { children: ReactNode }) {
  return <main className="flex min-h-dvh items-center justify-center px-4 py-10">{children}</main>;
}
