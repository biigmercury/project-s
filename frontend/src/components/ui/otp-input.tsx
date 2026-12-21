"use client";

import { useRef, type ClipboardEvent, type KeyboardEvent } from "react";
import { cn } from "@/lib/cn";

interface OtpInputProps {
  /** Applied to the first box so a <label htmlFor> points focus here. */
  id?: string;
  value: string;
  onChange: (value: string) => void;
  /** Called once the full code is entered — used to auto-submit without a click. */
  onComplete?: (value: string) => void;
  length?: number;
  disabled?: boolean;
  autoFocus?: boolean;
  invalid?: boolean;
  describedBy?: string;
  /** Group label for assistive tech. */
  label?: string;
}

/**
 * A row of single-character boxes for a numeric one-time code. Typing advances to the next
 * box, Backspace steps back, and paste/autofill spread across the boxes. When the last digit
 * lands, `onComplete` fires so the form can verify without the user clicking the button.
 */
export function OtpInput({
  id,
  value,
  onChange,
  onComplete,
  length = 6,
  disabled,
  autoFocus,
  invalid,
  describedBy,
  label = "Verification code",
}: OtpInputProps) {
  const inputs = useRef<(HTMLInputElement | null)[]>([]);
  const digits = Array.from({ length }, (_, i) => value[i] ?? "");

  function focusAt(i: number) {
    const el = inputs.current[Math.max(0, Math.min(length - 1, i))];
    el?.focus();
    el?.select();
  }

  function commit(next: string) {
    const clean = next.replace(/\D/g, "").slice(0, length);
    onChange(clean);
    if (clean.length === length) onComplete?.(clean);
  }

  /** Write `typed` digits starting at box `from`, returning the next empty position. */
  function place(from: number, typed: string) {
    const next = digits.slice();
    let pos = from;
    for (const ch of typed) {
      if (pos >= length) break;
      next[pos] = ch;
      pos += 1;
    }
    commit(next.join(""));
    focusAt(Math.min(pos, length - 1));
  }

  function handleChange(i: number, raw: string) {
    const typed = raw.replace(/\D/g, "");
    if (!typed) {
      const next = digits.slice();
      next[i] = "";
      commit(next.join(""));
      return;
    }
    place(i, typed);
  }

  function handleKeyDown(i: number, e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Backspace") {
      e.preventDefault();
      const next = digits.slice();
      if (digits[i]) {
        next[i] = "";
        commit(next.join(""));
      } else if (i > 0) {
        next[i - 1] = "";
        commit(next.join(""));
        focusAt(i - 1);
      }
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      focusAt(i - 1);
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      focusAt(i + 1);
    }
  }

  function handlePaste(i: number, e: ClipboardEvent<HTMLInputElement>) {
    const typed = e.clipboardData.getData("text").replace(/\D/g, "");
    if (!typed) return;
    e.preventDefault();
    place(i, typed);
  }

  return (
    <div role="group" aria-label={label} aria-describedby={describedBy} className="flex justify-between gap-2 sm:gap-2.5">
      {digits.map((d, i) => (
        <input
          key={i}
          ref={(el) => {
            inputs.current[i] = el;
          }}
          id={i === 0 ? id : undefined}
          type="text"
          inputMode="numeric"
          autoComplete={i === 0 ? "one-time-code" : "off"}
          autoFocus={autoFocus && i === 0}
          maxLength={1}
          value={d}
          disabled={disabled}
          aria-invalid={invalid || undefined}
          aria-label={`Digit ${i + 1} of ${length}`}
          onChange={(e) => handleChange(i, e.target.value)}
          onKeyDown={(e) => handleKeyDown(i, e)}
          onPaste={(e) => handlePaste(i, e)}
          onFocus={(e) => e.target.select()}
          className={cn(
            "h-12 w-full min-w-0 rounded-xl border bg-surface text-center font-mono text-lg font-medium text-ink shadow-sm outline-none transition-colors",
            "hover:border-line-strong focus:border-lime-strong focus:ring-2 focus:ring-lime-strong/30",
            invalid ? "border-danger" : "border-line",
            disabled && "cursor-not-allowed opacity-60",
          )}
        />
      ))}
    </div>
  );
}
