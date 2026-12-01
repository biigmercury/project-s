"use client";

import { cn } from "@/lib/cn";

/** On/off switch (role="switch"); the label is the visible text next to it. */
export function Switch({
  checked,
  onChange,
  label,
  description,
  disabled,
  className,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  description?: string;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn("flex w-full items-start gap-3 text-left disabled:cursor-not-allowed disabled:opacity-60", className)}
    >
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium">{label}</span>
        {description ? <span className="block text-xs text-ink-muted">{description}</span> : null}
      </span>
      <span
        aria-hidden
        className={cn(
          "relative mt-0.5 h-6 w-10 shrink-0 rounded-full transition-colors",
          checked ? "bg-lime" : "bg-surface-3 ring-1 ring-inset ring-line-strong",
        )}
      >
        <span
          className={cn(
            "absolute top-1 left-1 size-4 rounded-full shadow transition-transform",
            checked ? "translate-x-4 bg-on-lime" : "bg-surface",
          )}
        />
      </span>
    </button>
  );
}
