"use client";

import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { cn } from "@/lib/cn";

/**
 * Small motion pieces shared across the app. Everything is short and is cut
 * for people who've turned on "reduce motion" (globally in CSS, and here for
 * the JS-driven count-up).
 */

const reducedMotion = () =>
  typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Text that rises in when it changes ("Send" → "Sent", "Take over" → "You're
 * handling"). The first render shows it still, so nothing moves on page load.
 */
export function SwapText({ children, className }: { children: string; className?: string }) {
  const [prev, setPrev] = useState(children);
  const [changed, setChanged] = useState(false);
  if (prev !== children) {
    setPrev(children);
    setChanged(true);
  }
  return (
    <span key={children} className={cn("inline-block", changed && "animate-swap-in", className)}>
      {children}
    </span>
  );
}

/** A green tick in a circle that draws itself: success moments (saved, connected, sent). */
export function SuccessCheck({ className, animate = true }: { className?: string; animate?: boolean }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden className={cn("size-4 shrink-0 text-lime-text", className)}>
      <circle
        cx="12"
        cy="12"
        r="10"
        stroke="currentColor"
        strokeWidth="2"
        pathLength={1}
        strokeDasharray="1"
        className={animate ? "origin-center -rotate-90 animate-ring" : undefined}
      />
      <path
        d="M7.5 12.5l3 3 6-6.5"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        pathLength={1}
        strokeDasharray="1"
        className={animate ? "animate-draw" : undefined}
      />
    </svg>
  );
}

/**
 * A number that counts up to its value on first show, and from the old value
 * to the new one when it changes. Screen readers get the final number only.
 */
export function CountUp({
  value,
  format = (n) => Math.round(n).toLocaleString(),
  duration = 700,
  className,
}: {
  value: number;
  format?: (n: number) => string;
  duration?: number;
  className?: string;
}) {
  const [shown, setShown] = useState(reducedMotion() ? value : 0);
  const from = useRef(shown);

  useEffect(() => {
    // No motion wanted, or a background tab (no frames): show the real number.
    if (reducedMotion() || document.hidden) {
      from.current = value;
      const id = window.setTimeout(() => setShown(value), 0);
      return () => window.clearTimeout(id);
    }
    // Safety net: land on the real number even if animation frames never come.
    const settle = window.setTimeout(() => {
      from.current = value;
      setShown(value);
    }, duration + 150);
    const start = performance.now();
    const begin = from.current;
    let id = 0;
    const step = (now: number) => {
      const t = Math.min((now - start) / duration, 1);
      const eased = 1 - Math.pow(1 - t, 3);
      const v = begin + (value - begin) * eased;
      from.current = v;
      setShown(v);
      if (t < 1) id = requestAnimationFrame(step);
    };
    id = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(id);
      window.clearTimeout(settle);
    };
  }, [value, duration]);

  return (
    <span className={cn("tabular-nums", className)}>
      <span aria-hidden>{format(shown)}</span>
      <span className="sr-only">{format(value)}</span>
    </span>
  );
}

/** Shakes the element once each time `trigger` changes to a new truthy value (errors). */
export function useShake(ref: RefObject<HTMLElement | null>, trigger: unknown) {
  useEffect(() => {
    if (!trigger || !ref.current || reducedMotion()) return;
    ref.current.animate(
      [
        { transform: "translateX(0)" },
        { transform: "translateX(-6px)" },
        { transform: "translateX(5px)" },
        { transform: "translateX(-3px)" },
        { transform: "translateX(2px)" },
        { transform: "translateX(0)" },
      ],
      { duration: 380, easing: "ease-in-out" },
    );
  }, [ref, trigger]);
}

/** Wraps a field or form error so it shakes once when a new error appears. */
export function Shake({ trigger, children, className }: { trigger: unknown; children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useShake(ref, trigger);
  return (
    <div ref={ref} className={className}>
      {children}
    </div>
  );
}
