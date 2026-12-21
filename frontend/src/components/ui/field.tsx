import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { Shake } from "./motion";

interface FieldProps {
  id: string;
  label: string;
  hint?: ReactNode;
  error?: string;
  children: ReactNode;
  className?: string;
}

/**
 * Label + control + hint/error. Controls should set
 * `aria-describedby={fieldDescribedBy(id, { hint, error })}` and `aria-invalid`.
 */
export function Field({ id, label, hint, error, children, className }: FieldProps) {
  return (
    <div className={cn("space-y-1.5", className)}>
      <label htmlFor={id} className="block text-sm font-medium text-ink">
        {label}
      </label>
      {/* The control shakes once when a new error shows up. */}
      <Shake trigger={error}>{children}</Shake>
      {error ? (
        <p id={`${id}-error`} className="text-sm text-danger-text">
          {error}
        </p>
      ) : hint ? (
        <p id={`${id}-hint`} className="text-xs text-ink-subtle">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

export function fieldDescribedBy(
  id: string,
  { hint, error }: { hint?: ReactNode; error?: string },
): string | undefined {
  if (error) return `${id}-error`;
  if (hint) return `${id}-hint`;
  return undefined;
}

export const inputClass =
  // pointer-coarse:text-base keeps touch controls at 16px so iOS Safari doesn't zoom the page in on focus.
  "w-full rounded-xl border border-line bg-surface px-3 py-2.5 text-sm pointer-coarse:text-base text-ink placeholder:text-ink-subtle " +
  "transition-colors hover:border-line-strong disabled:cursor-not-allowed disabled:opacity-60 " +
  "aria-[invalid=true]:border-danger";
