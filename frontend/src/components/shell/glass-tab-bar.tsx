"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { Ellipsis, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/cn";
import { NavBadge } from "./nav-badge";
import { isActivePath, NOTIFICATIONS_ITEM, type NavItem } from "./nav-items";
import { MoreSheet } from "./more-menu";
import { useTourWantsMoreSheet } from "@/components/onboarding/product-tour";

/** Bar geometry (px). The active icon floats in a notch cut into the top edge. */
const H = 68; // bar height
const R = 28; // bar corner radius (rounded ends, like a pill)
const CIRCLE = 50; // active circle diameter
const CIRCLE_Y = -2; // circle centre: raised so about half sits above the bar (elevated)
const NOTCH_R = CIRCLE / 2 + 7; // half the notch's width at the circle
const NOTCH_D = 34; // notch depth
const SHOULDER = 24; // wide, soft curve from the flat top into the notch
const MIN_SHOULDER = 10; // never sharper than this, even next to a rounded end
const LABEL_Y = 42; // active name, under the circle

/** Side padding inside the bar, so the end icons aren't jammed against the rounded ends. */
const PAD = 12;
/**
 * The active tab's slot is wide enough to hold the whole notch, so even at
 * either end the notch clears the rounded corner; the other icons share the
 * rest of the bar evenly, which spreads them out towards the ends.
 */
const ACTIVE_SLOT = 2 * (NOTCH_R + MIN_SHOULDER) + 2 * (R - PAD);

/** The glass outline with a notch centred on `cx`, as an SVG path for a `w`-wide bar. */
function barPath(w: number, cx: number | null): string {
  const top =
    cx === null
      ? `L ${w - R} 0`
      : (() => {
          // Each shoulder shrinks if a rounded end is close, so the curve never hits the corner.
          const sL = Math.max(MIN_SHOULDER, Math.min(SHOULDER, cx - NOTCH_R - R));
          const sR = Math.max(MIN_SHOULDER, Math.min(SHOULDER, w - R - cx - NOTCH_R));
          const x1 = Math.max(R, cx - NOTCH_R - sL);
          const x2 = Math.min(w - R, cx + NOTCH_R + sR);
          return [
            `L ${x1} 0`,
            `C ${x1 + sL * 0.9} 0, ${cx - NOTCH_R * 0.95} ${NOTCH_D}, ${cx} ${NOTCH_D}`,
            `C ${cx + NOTCH_R * 0.95} ${NOTCH_D}, ${x2 - sR * 0.9} 0, ${x2} 0`,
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
  // The welcome tour opens the sheet to point at pages inside it.
  const tourSheet = useTourWantsMoreSheet();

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
  // Leads (home) sits in the middle, like the design's centre button.
  const home = slots.findIndex((s) => s.key === "/dashboard");
  if (home >= 0) slots.splice(Math.floor((slots.length - 1) / 2), 0, ...slots.splice(home, 1));
  const activeIndex = slots.findIndex((s) => s.active);
  const inner = Math.max(width - PAD * 2, 0);
  const activeW = activeIndex >= 0 ? Math.min(ACTIVE_SLOT, inner / 2) : 0;
  const otherW = (inner - activeW) / Math.max(slots.length - (activeIndex >= 0 ? 1 : 0), 1);
  const slotWidth = (i: number) => (i === activeIndex ? activeW : otherW);
  const target = width && activeIndex >= 0 ? PAD + activeIndex * otherW + activeW / 2 : null;
  const cx = useGlide(target);
  const active = activeIndex >= 0 ? slots[activeIndex] : null;
  const path = width ? barPath(width, cx) : "";
  const ActiveIcon = active?.icon;

  return (
    <>
      <div ref={wrapRef} className="relative w-full max-w-md" style={{ height: H }}>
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
              {/* One edge: a faint line that traces the notch (a white rim vanishes on light glass). */}
              <path d={path} fill="none" stroke="var(--tabbar-outline)" strokeWidth="1" />
            </svg>

            {/* The raised circle and its name, gliding with the notch. */}
            {active && cx !== null && ActiveIcon ? (
              <>
                {/* Lime glow pooling under the circle, inside the notch. */}
                <span
                  aria-hidden
                  className="pointer-events-none absolute rounded-full bg-lime opacity-45 blur-xl"
                  style={{ width: CIRCLE, height: CIRCLE * 0.6, left: cx - CIRCLE / 2, top: CIRCLE_Y + 4 }}
                />
                <span
                  aria-hidden
                  data-tour={active.item?.href}
                  className="glass-lens pointer-events-none absolute flex items-center justify-center rounded-full"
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
        <ul className="relative flex h-full" style={{ paddingInline: PAD }}>
          {slots.map((slot, i) => {
            const Icon = slot.icon;
            const inner = (
              <span
                data-tour={slot.active ? undefined : slot.item?.href}
                className={cn("relative transition-opacity duration-200", slot.active && "opacity-0")}
              >
                <Icon className="size-[1.35rem]" aria-hidden />
                {slot.item ? <NavBadge item={slot.item} className="absolute -top-2 -right-3" /> : null}
              </span>
            );
            const cls = "flex h-full w-full items-center justify-center text-ink-muted transition-colors hover:text-ink";
            return (
              <li
                key={slot.key}
                className="shrink-0 transition-[width] duration-[380ms] ease-out motion-reduce:transition-none"
                style={{ width: width ? slotWidth(i) : `${100 / slots.length}%` }}
              >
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
      <MoreSheet open={moreOpen || tourSheet} onClose={() => setMoreOpen(false)} items={overflow} pathname={pathname} />
    </>
  );
}
