"use client";

import { useId, useState, type KeyboardEvent } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/cn";
import { inputClass } from "./field";

/**
 * A list of short phrases (keywords) as removable chips, plus a box to add
 * more: Enter or comma adds, Backspace on an empty box removes the last one.
 */
export function ChipsInput({
  label,
  values,
  onChange,
  placeholder,
  disabled,
  maxLength = 60,
  maxItems,
  error,
  hint,
}: {
  label: string;
  values: string[];
  onChange: (values: string[]) => void;
  placeholder?: string;
  disabled?: boolean;
  maxLength?: number;
  maxItems?: number;
  error?: string;
  hint?: string;
}) {
  const id = useId();
  const [draft, setDraft] = useState("");
  const full = maxItems !== undefined && values.length >= maxItems;

  function add(raw: string) {
    const items = raw
      .split(",")
      .map((v) => v.trim())
      .filter(Boolean)
      .filter((v) => !values.some((x) => x.toLowerCase() === v.toLowerCase()));
    if (items.length) onChange([...values, ...items].slice(0, maxItems ?? Infinity));
    setDraft("");
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Enter" || event.key === ",") {
      event.preventDefault();
      add(draft);
    } else if (event.key === "Backspace" && !draft && values.length) {
      onChange(values.slice(0, -1));
    }
  }

  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-sm font-medium">
        {label}
      </label>
      <div
        className={cn(
          inputClass,
          "flex min-h-11 flex-wrap items-center gap-1.5 py-1.5",
          error && "border-danger",
          disabled && "opacity-60",
        )}
      >
        {values.map((value) => (
          <span key={value} className="inline-flex h-7 items-center gap-0.5 rounded-full bg-surface-3 pr-0.5 pl-2.5 text-xs font-medium">
            {value}
            {!disabled ? (
              <button
                type="button"
                aria-label={`Remove ${value}`}
                onClick={() => onChange(values.filter((v) => v !== value))}
                className="flex size-6 items-center justify-center rounded-full text-ink-muted hover:bg-line hover:text-ink"
              >
                <X className="size-3.5" aria-hidden />
              </button>
            ) : null}
          </span>
        ))}
        {!disabled && !full ? (
          <input
            id={id}
            value={draft}
            maxLength={maxLength}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={onKeyDown}
            onBlur={() => draft.trim() && add(draft)}
            placeholder={values.length ? "Add another" : placeholder}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? `${id}-error` : hint ? `${id}-hint` : undefined}
            className="h-7 min-w-28 flex-1 bg-transparent text-sm pointer-coarse:text-base outline-none placeholder:text-ink-subtle"
          />
        ) : null}
      </div>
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
