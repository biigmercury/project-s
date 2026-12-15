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

const SHAKE: Keyframe[] = [
  { transform: "translateX(0)" },
  { transform: "translateX(-6px)" },
  { transform: "translateX(5px)" },
  { transform: "translateX(-3px)" },
  { transform: "translateX(2px)" },
  { transform: "translateX(0)" },
];

/** Shakes elements once, side to side (skipped for reduced motion). */
export function shake(...elements: (Element | null | undefined)[]) {
  if (reducedMotion()) return;
  for (const el of elements) el?.animate(SHAKE, { duration: 380, easing: "ease-in-out" });
}

/** Shakes the element once each time `trigger` changes to a new truthy value (errors). */
export function useShake(ref: RefObject<HTMLElement | null>, trigger: unknown) {
  useEffect(() => {
    if (trigger) shake(ref.current);
  }, [ref, trigger]);
}

/** Marks a form control's box: what shakes when the field, or the whole form, has an error. */
export const SHAKE_BOX_ATTR = "data-shake-box";

/** Wraps a form control so its box shakes once when a new error appears (the message below stays still). */
export function Shake({ trigger, children, className }: { trigger: unknown; children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useShake(ref, trigger);
  return (
    <div ref={ref} className={className} {...{ [SHAKE_BOX_ATTR]: "" }}>
      {children}
    </div>
  );
}

/**
 * For a form-level error ("Email or password is incorrect"): shakes the input
 * boxes of the form the message sits in, not the message itself.
 */
export function useShakeFormFields(ref: RefObject<HTMLElement | null>, trigger: unknown) {
  useEffect(() => {
    const form = ref.current?.closest("form");
    if (!trigger || !form) return;
    const boxes = form.querySelectorAll(`[${SHAKE_BOX_ATTR}]`);
    shake(...(boxes.length ? boxes : form.querySelectorAll("input:not([type=hidden]):not([type=checkbox]), textarea, select")));
  }, [ref, trigger]);
}

const CONFETTI_COLORS = ["#c6f432", "#a3d40f", "#0b0b0b", "#ffffff", "#f5c542", "#5fd3a5"];

/**
 * A short confetti burst from a point (defaults to the toast corner). Only for
 * a real win: a customer marked Converted. Skipped for reduced motion.
 */
export function burstConfetti(origin?: { x: number; y: number }) {
  if (typeof document === "undefined" || reducedMotion()) return;
  const x = origin?.x ?? (window.innerWidth >= 640 ? window.innerWidth - 180 : window.innerWidth / 2);
  const y = origin?.y ?? window.innerHeight - (window.innerWidth >= 640 ? 90 : 150);
  const layer = document.createElement("div");
  layer.setAttribute("aria-hidden", "true");
  layer.dataset.confetti = "";
  layer.style.cssText = "position:fixed;inset:0;pointer-events:none;z-index:2147483647;overflow:hidden";
  document.body.appendChild(layer);

  const pieces = 44;
  const done: Promise<unknown>[] = [];
  for (let i = 0; i < pieces; i++) {
    const p = document.createElement("span");
    const w = 5 + Math.random() * 5;
    const round = Math.random() < 0.3;
    p.style.cssText = `position:absolute;left:${x}px;top:${y}px;width:${w}px;height:${round ? w : w * 1.6}px;border-radius:${round ? "50%" : "1px"};background:${CONFETTI_COLORS[i % CONFETTI_COLORS.length]};box-shadow:0 0 0 0.5px rgba(0,0,0,.08)`;
    layer.appendChild(p);
    // Fan upward, then fall with a little drift.
    const angle = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 0.9;
    const speed = 160 + Math.random() * 200;
    const dx = Math.cos(angle) * speed;
    const dy = Math.sin(angle) * speed;
    const spin = (Math.random() - 0.5) * 900;
    const duration = 1100 + Math.random() * 700;
    const anim = p.animate(
      [
        { transform: "translate(-50%,-50%) translate(0,0) rotate(0deg)", opacity: 1 },
        { transform: `translate(-50%,-50%) translate(${dx}px,${dy}px) rotate(${spin / 2}deg)`, opacity: 1, offset: 0.35 },
        { transform: `translate(-50%,-50%) translate(${dx * 1.3}px,${dy + 260}px) rotate(${spin}deg)`, opacity: 0 },
      ],
      { duration, easing: "cubic-bezier(.2,.7,.4,1)", fill: "forwards" },
    );
    done.push(anim.finished.catch(() => undefined));
  }
  // Clean up when every piece has landed (or after a cap, for a background tab).
  const cap = window.setTimeout(() => layer.remove(), 2600);
  void Promise.all(done).then(() => {
    window.clearTimeout(cap);
    layer.remove();
  });
}

/**
 * Holds an icon that swaps for another (moon ↔ sun, copy → check). The new one
 * spins and grows in; the first render stays still.
 */
export function SwapIcon({ swapKey, children, className }: { swapKey: string; children: ReactNode; className?: string }) {
  const [prev, setPrev] = useState(swapKey);
  const [changed, setChanged] = useState(false);
  if (prev !== swapKey) {
    setPrev(swapKey);
    setChanged(true);
  }
  return (
    <span key={swapKey} aria-hidden className={cn("inline-flex shrink-0", changed && "animate-icon-in", className)}>
      {children}
    </span>
  );
}
