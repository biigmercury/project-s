"use client";

import { X } from "lucide-react";
import { cn } from "@/lib/cn";

const DISSOLVE_MS = 180;

/**
 * The × inside a search box. The typed text blurs and fades away, then the box
 * empties and keeps focus. Sits at the input's right edge (give it pr-10).
 */
export function ClearInputButton({
  inputId,
  value,
  onClear,
  label = "Clear search",
  className,
}: {
  inputId: string;
  value: string;
  onClear: () => void;
  label?: string;
  className?: string;
}) {
  if (!value) return null;

  const clear = () => {
    const input = document.getElementById(inputId) as HTMLInputElement | null;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!input || reduce || document.hidden) {
      onClear();
      input?.focus();
      return;
    }
    const color = getComputedStyle(input).color;
    const anim = input.animate(
      [
        { color, textShadow: "0 0 0 transparent", letterSpacing: "normal" },
        { color: "transparent", textShadow: `0 0 7px ${color}`, letterSpacing: "0.06em" },
      ],
      { duration: DISSOLVE_MS, easing: "ease-in" },
    );
    // A timer too, so the clear happens even if the animation never reports back.
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      anim.cancel();
      onClear();
      input.focus();
    };
    anim.finished.then(finish, finish);
    window.setTimeout(finish, DISSOLVE_MS + 60);
  };

  return (
    <button
      type="button"
      onClick={clear}
      aria-label={label}
      className={cn(
        "absolute top-1/2 right-2 z-10 flex size-7 -translate-y-1/2 animate-pop items-center justify-center rounded-full text-ink-muted transition-colors hover:bg-surface-3 hover:text-ink",
        className,
      )}
    >
      <X className="size-4" aria-hidden />
    </button>
  );
}
