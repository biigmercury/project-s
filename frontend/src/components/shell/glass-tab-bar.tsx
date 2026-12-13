"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { Ellipsis, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/cn";
import { NavBadge } from "./nav-badge";
import { isActivePath, NOTIFICATIONS_ITEM, type NavItem } from "./nav-items";
import { MoreSheet } from "./more-menu";

/** Bar geometry (px). The active icon floats in a notch cut into the top edge. */
const H = 68; // bar height
const R = 26; // bar corner radius
const CIRCLE = 52; // active circle diameter
const CIRCLE_Y = 8; // circle centre, measured from the bar's top edge
const NOTCH_R = CIRCLE / 2 + 8; // half the notch width at its widest
const NOTCH_D = 40; // notch depth
const SHOULDER = 14; // curve that rounds the notch into the flat top
const LABEL_Y = 46; // active name, under the circle

/** The glass outline with a notch centred on `cx`, as an SVG path for a `w`-wide bar. */
function barPath(w: number, cx: number | null): string {
  const top =
    cx === null
      ? `L ${w - R} 0`
      : (() => {
          const x1 = Math.max(R, cx - NOTCH_R - SHOULDER);
          const x2 = Math.min(w - R, cx + NOTCH_R + SHOULDER);
          return [
            `L ${x1} 0`,
            `C ${x1 + SHOULDER} 0, ${cx - NOTCH_R} ${NOTCH_D}, ${cx} ${NOTCH_D}`,
            `C ${cx + NOTCH_R} ${NOTCH_D}, ${x2 - SHOULDER} 0, ${x2} 0`,
            `L ${w - R} 0`,
          ].join(" ");
        })();
  return [
    `M ${R} 0`,
    top,
    `A ${R} ${R} 0 0 1 ${w} ${R}`,
    `L ${w} ${H - R}`,
    `A ${R} ${R} 0 0 1 ${w - R} ${H}`,
    `L ${R} ${H}`,
    `A ${R} ${R} 0 0 1 0 ${H - R}`,
    `L 0 ${R}`,
    `A ${R} ${R} 0 0 1 ${R} 0`,
    "Z",
  ].join(" ");
}

/** Eases the notch to the new tab instead of jumping (skipped for reduced motion). */
function useGlide(target: number | null): number | null {
  const [value, setValue] = useState(target);
  const current = useRef(target);

  useEffect(() => {
    if (target === null || current.current === null || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      current.current = target;
      const id = requestAnimationFrame(() => setValue(target));
      return () => cancelAnimationFrame(id);
    }
    const from = current.current;
    const start = performance.now();
    const DURATION = 380;
    let id = 0;
    const step = (now: number) => {
      const t = Math.min((now - start) / DURATION, 1);
      const eased = 1 - Math.pow(1 - t, 3);
      const x = from + (target - from) * eased;
      current.current = x;
      setValue(x);
      if (t < 1) id = requestAnimationFrame(step);
    };
    id = requestAnimationFrame(step);
    return () => cancelAnimationFrame(id);
  }, [target]);

  return value;
}

interface Slot {
  key: string;
  label: string;
  icon: LucideIcon;
  item?: NavItem;
  active: boolean;
}

/**
 * Phone navigation: a liquid-glass bar. Tabs are icons only; the current one
 * rises into a glowing circle sitting in a notch, with its name underneath.
 * Pages that don't fit go in "More" (names kept under their icons there).
 */
export function GlassTabBar({ items, overflow, pathname }: { items: NavItem[]; overflow: NavItem[]; pathname: string }) {
  const clipId = useId().replace(/:/g, "");
  const wrapRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [moreOpen, setMoreOpen] = useState(false);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const moreActive =
    overflow.some((i) => isActivePath(pathname, i.href)) || isActivePath(pathname, NOTIFICATIONS_ITEM.href);
  const slots: Slot[] = [
    ...items.map((item) => ({ key: item.href, label: item.label, icon: item.icon, item, active: isActivePath(pathname, item.href) })),
    ...(overflow.length ? [{ key: "more", label: "More", icon: Ellipsis, active: moreActive }] : []),
  ];
  const activeIndex = slots.findIndex((s) => s.active);
  const slotW = width / Math.max(slots.length, 1);
  const target = width && activeIndex >= 0 ? (activeIndex + 0.5) * slotW : null;
  const cx = useGlide(target);
  const active = activeIndex >= 0 ? slots[activeIndex] : null;
  const path = width ? barPath(width, cx) : "";
  const ActiveIcon = active?.icon;

  return (
    <>
      <div ref={wrapRef} className="relative w-full max-w-sm" style={{ height: H }}>
        {width ? (
          <>
            {/* Frosted layer, cut to the bar's shape (notch included). */}
            <div
              aria-hidden
              className="absolute inset-0"
              style={{
                clipPath: `path("${path}")`,
                background: "linear-gradient(180deg, var(--tabbar-top), var(--tabbar-bottom))",
                WebkitBackdropFilter: "blur(26px) saturate(190%) brightness(1.05)",
                backdropFilter: "blur(26px) saturate(190%) brightness(1.05)",
              }}
            />
            {/* Rim, sheen and soft shadow drawn on the same outline. */}
            <svg aria-hidden className="pointer-events-none absolute inset-0 overflow-visible" width={width} height={H}>
              <defs>
                <clipPath id={`${clipId}-clip`}>
                  <path d={path} />
                </clipPath>
                <linearGradient id={`${clipId}-sheen`} x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0" stopColor="var(--liquid-sheen)" />
                  <stop offset="0.4" stopColor="var(--liquid-sheen)" stopOpacity="0" />
                </linearGradient>
                {/* Everything except the bar: the shadow falls outside the glass, never through it. */}
                <mask id={`${clipId}-outside`} maskUnits="userSpaceOnUse" x={-40} y={-40} width={width + 80} height={H + 80}>
                  <rect x={-40} y={-40} width={width + 80} height={H + 80} fill="white" />
                  <path d={path} fill="black" />
                </mask>
                <filter id={`${clipId}-shadow`} x="-20%" y="-40%" width="140%" height="200%">
                  <feGaussianBlur stdDeviation="10" />
                </filter>
              </defs>
              <g mask={`url(#${clipId}-outside)`}>
                <path d={path} fill="var(--liquid-shadow)" opacity="0.6" transform="translate(0 10)" filter={`url(#${clipId}-shadow)`} />
              </g>
              <path d={path} fill={`url(#${clipId}-sheen)`} />
              {/* Inner glow along the bottom, clipped inside the glass. */}
              <path d={path} fill="none" stroke="var(--liquid-shadow)" strokeWidth="10" opacity="0.18" clipPath={`url(#${clipId}-clip)`} transform="translate(0 4)" />
              <path d={path} fill="none" stroke="var(--tabbar-outline)" strokeWidth="1" />
              <path d={path} fill="none" stroke="var(--liquid-rim)" strokeWidth="1.5" clipPath={`url(#${clipId}-clip)`} />
            </svg>

            {/* The raised circle and its name, gliding with the notch. */}
            {active && cx !== null && ActiveIcon ? (
              <>
                {/* Lime glow pooling under the circle, inside the notch. */}
                <span
                  aria-hidden
                  className="pointer-events-none absolute rounded-full bg-lime opacity-50 blur-xl"
                  style={{ width: CIRCLE, height: CIRCLE * 0.6, left: cx - CIRCLE / 2, top: CIRCLE_Y + 4 }}
                />
                <span
                  aria-hidden
                  className="glass-lens pointer-events-none absolute flex items-center justify-center rounded-full ring-4 ring-white/40"
                  style={{ width: CIRCLE, height: CIRCLE, left: cx - CIRCLE / 2, top: CIRCLE_Y - CIRCLE / 2 }}
                >
                  <ActiveIcon className="size-[1.35rem]" />
                  {active.item ? <NavBadge item={active.item} className="absolute -top-1 -right-1" /> : null}
                </span>
                <span
                  aria-hidden
                  className="pointer-events-none absolute -translate-x-1/2 text-[11px] font-semibold whitespace-nowrap text-ink"
                  style={{ left: cx, top: LABEL_Y }}
                >
                  {active.label}
                </span>
              </>
            ) : null}
          </>
        ) : null}

        {/* Tap targets: one per slot, full height. */}
        <ul className="relative flex h-full">
          {slots.map((slot) => {
            const Icon = slot.icon;
            const inner = (
              <span className={cn("relative transition-opacity duration-200", slot.active && "opacity-0")}>
                <Icon className="size-[1.35rem]" aria-hidden />
                {slot.item ? <NavBadge item={slot.item} className="absolute -top-2 -right-3" /> : null}
              </span>
            );
            const cls = "flex h-full w-full items-center justify-center text-ink-muted transition-colors hover:text-ink";
            return (
              <li key={slot.key} className="flex-1">
                {slot.item ? (
                  <Link href={slot.item.href} aria-label={slot.label} aria-current={slot.active ? "page" : undefined} className={cls}>
                    {inner}
                  </Link>
                ) : (
                  <button type="button" aria-label="More pages" aria-haspopup="dialog" aria-expanded={moreOpen} onClick={() => setMoreOpen(true)} className={cls}>
                    {inner}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      </div>
      <MoreSheet open={moreOpen} onClose={() => setMoreOpen(false)} items={overflow} pathname={pathname} />
    </>
  );
}
