"use client";

import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import { usePathname } from "next/navigation";
import { useCompleteTour } from "@/features/auth/use-auth";
import { useCurrentUser } from "@/lib/session/session-context";
import { Button } from "@/components/ui/button";
import type { NavItem } from "@/components/shell/nav-items";

/**
 * Welcome tour, shown once per account after sign-up (or after joining a team
 * through an invite). The page dims, one feature at a time stays lit, and a card
 * beside it says what it's for. The main steps are the phone bar's pages; after
 * them people can skip, or carry on through the pages under "More".
 *
 * Seen-ness lives on the account (`tourCompletedAt`), so another device or
 * browser won't show it again. "Take the tour" in the account menu replays it.
 */

// ---------------------------------------------------------------------------
// Store: whether the tour is running, and whether it needs the phone's More sheet open.
// ---------------------------------------------------------------------------

interface TourStore {
  running: boolean;
  sheet: boolean;
}
let store: TourStore = { running: false, sheet: false };
const listeners = new Set<() => void>();
const IDLE: TourStore = { running: false, sheet: false };

function setStore(patch: Partial<TourStore>) {
  store = { ...store, ...patch };
  listeners.forEach((l) => l());
}
function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}
function useTourStore(): TourStore {
  return useSyncExternalStore(subscribe, () => store, () => IDLE);
}

/** Starts (or replays) the tour. */
export function startTour() {
  setStore({ running: true });
}

/** The phone tab bar opens its More sheet while the tour points at something inside it. */
export function useTourWantsMoreSheet(): boolean {
  return useTourStore().sheet;
}

// ---------------------------------------------------------------------------
// Steps
// ---------------------------------------------------------------------------

/** Targets carry `data-tour="<href>"`: nav links, the tab bar, the More sheet and the bell. */
const COPY: Record<string, { title: string; body: string }> = {
  "/dashboard": {
    title: "Leads",
    body: "Welcome! Every WhatsApp chat lands here. Chats that need a person sit at the top, so you never miss one.",
  },
  "/notifications": {
    title: "Notifications",
    body: "When the auto-reply can't answer, you're pinged here. Open the chat and tap Take over to reply yourself.",
  },
  "/follow-ups": {
    title: "Follow-ups",
    body: "Leads you need to get back to, soonest first. Schedule a message and it sends itself at that time.",
  },
  "/insights": {
    title: "Insights",
    body: "How your WhatsApp is doing: chats coming in, how fast you reply and how many leads you win.",
  },
  "/billing": {
    title: "Billing",
    body: "What WhatsApp has charged this month, and a spend limit so the cost never surprises you.",
  },
  "/contacts": {
    title: "Contacts",
    body: "Everyone who's messaged you, plus anyone you import. Group them into lists for broadcasts.",
  },
  "/broadcasts": {
    title: "Broadcasts",
    body: "Send one message to a whole contact list, like a promo or a class reminder.",
  },
  "/replies": {
    title: "Replies",
    body: "The answers your auto-reply sends. Add a keyword and what to reply when a customer uses it.",
  },
  "/settings": {
    title: "Settings",
    body: "Your business details, WhatsApp numbers and team.",
  },
};

interface Step {
  target: string;
  title: string;
  body: string;
}

function toStep(href: string): Step | null {
  const copy = COPY[href];
  return copy ? { target: href, ...copy } : null;
}

const PHONE_QUERY = "(max-width: 767px)";
function useIsPhone(): boolean {
  return useSyncExternalStore(
    (l) => {
      const m = window.matchMedia(PHONE_QUERY);
      m.addEventListener("change", l);
      return () => m.removeEventListener("change", l);
    },
    () => window.matchMedia(PHONE_QUERY).matches,
    () => false,
  );
}

function findTarget(target: string): HTMLElement | null {
  const all = document.querySelectorAll<HTMLElement>(`[data-tour="${CSS.escape(target)}"]`);
  for (const el of all) {
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) return el;
  }
  return null;
}

const seenKey = (userId: string) => `sb:tour-seen:${userId}`;

// ---------------------------------------------------------------------------
// Entry point, rendered once in the app shell.
// ---------------------------------------------------------------------------

export function ProductTour({ bar, more }: { bar: NavItem[]; more: NavItem[] }) {
  const user = useCurrentUser();
  const pathname = usePathname();
  const { running } = useTourStore();
  const complete = useCompleteTour();

  // First visit to Leads after signing up (or joining a team): start once.
  useEffect(() => {
    if (user.tourCompletedAt !== null || pathname !== "/dashboard") return;
    if (window.sessionStorage.getItem(seenKey(user.id))) return;
    const id = window.setTimeout(startTour, 700);
    return () => window.clearTimeout(id);
  }, [user.tourCompletedAt, user.id, pathname]);

  if (!running) return null;

  // Main: Leads, the bell, then the rest of the bar. Extra: everything under More.
  const main = ["/dashboard", "/notifications", ...bar.map((i) => i.href).filter((h) => h !== "/dashboard")]
    .map(toStep)
    .filter((s): s is Step => s !== null);
  const extra = more.map((i) => toStep(i.href)).filter((s): s is Step => s !== null);

  const finish = () => {
    setStore({ running: false, sheet: false });
    window.sessionStorage.setItem(seenKey(user.id), "1");
    if (user.tourCompletedAt === null) complete.mutate();
  };

  return <TourRunner main={main} extra={extra} sheetHrefs={more.map((i) => i.href)} onFinish={finish} />;
}

// ---------------------------------------------------------------------------
// Overlay
// ---------------------------------------------------------------------------

const PAD = 6; // space between the feature and the lit ring
const GAP = 14; // space between the ring and the card
const EDGE = 12; // keep the card this far from the screen edge

function TourRunner({
  main,
  extra,
  sheetHrefs,
  onFinish,
}: {
  main: Step[];
  extra: Step[];
  sheetHrefs: string[];
  onFinish: () => void;
}) {
  const steps = [...main, ...extra];
  const [index, setIndex] = useState(0);
  const step = steps[Math.min(index, steps.length - 1)];
  const isPhone = useIsPhone();
  const needsSheet = isPhone && sheetHrefs.includes(step.target);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const [card, setCard] = useState({ w: 320, h: 180 });

  const atCheckpoint = index === main.length - 1 && extra.length > 0;
  const isLast = index === steps.length - 1;
  const inExtra = index >= main.length;

  // Native modal dialog: focus stays in the card, the page behind is inert.
  useLayoutEffect(() => {
    const d = dialogRef.current;
    if (d && !d.open) {
      d.showModal();
      d.querySelector<HTMLElement>("[data-tour-primary]")?.focus();
    }
  }, []);

  // Open the phone's More sheet for steps that live inside it.
  useEffect(() => {
    setStore({ sheet: needsSheet });
    if (!needsSheet) return;
    // The sheet opens in the top layer above the tour; put the tour back on top.
    let inner = 0;
    const outer = requestAnimationFrame(() => {
      inner = requestAnimationFrame(() => {
        const d = dialogRef.current;
        if (d?.open) {
          d.close();
          d.showModal();
          d.querySelector<HTMLElement>("[data-tour-primary]")?.focus();
        }
      });
    });
    return () => {
      cancelAnimationFrame(outer);
      cancelAnimationFrame(inner);
    };
  }, [needsSheet]);

  useEffect(() => () => setStore({ sheet: false }), []);

  // Follow the feature on screen (the tab bar glides, the sheet slides in, the page scrolls).
  useEffect(() => {
    findTarget(step.target)?.scrollIntoView({ block: "nearest", inline: "nearest" });
    let id = 0;
    let last = "";
    const tick = () => {
      const r = findTarget(step.target)?.getBoundingClientRect() ?? null;
      const sig = r ? `${Math.round(r.x)},${Math.round(r.y)},${Math.round(r.width)},${Math.round(r.height)}` : "none";
      if (sig !== last) {
        last = sig;
        setRect(r);
      }
      id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [step.target]);

  // Card size, for placing it beside the feature.
  useEffect(() => {
    const el = cardRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setCard({ w: el.offsetWidth, h: el.offsetHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const next = () => (isLast ? onFinish() : setIndex((i) => i + 1));
  const back = () => setIndex((i) => Math.max(0, i - 1));

  const { spot, hole, cardStyle } = place(rect, card);
  const count = inExtra ? `${index - main.length + 1} of ${extra.length}` : `${index + 1} of ${main.length}`;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="tour-title"
      aria-describedby="tour-body"
      onCancel={(e) => {
        e.preventDefault();
        onFinish();
      }}
      onKeyDown={(e) => {
        if (e.key === "ArrowRight") next();
        if (e.key === "ArrowLeft") back();
      }}
      className="no-enter fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none overflow-hidden bg-transparent p-0 backdrop:bg-transparent backdrop:backdrop-blur-none"
    >
      {/* Blur and dim the page, with a sharp hole cut around the feature... */}
      <div
        aria-hidden
        className="pointer-events-none fixed inset-0 bg-black/55 transition-[clip-path] duration-300 ease-out motion-reduce:transition-none"
        style={{ clipPath: hole, WebkitBackdropFilter: "blur(5px)", backdropFilter: "blur(5px)" }}
      />
      {/* ...and a lime ring around it. */}
      {spot ? (
        <div
          aria-hidden
          className="pointer-events-none fixed transition-all duration-300 ease-out motion-reduce:transition-none"
          style={spot}
        />
      ) : null}

      <div
        ref={cardRef}
        role="group"
        aria-roledescription="tour step"
        className="fixed w-[min(20rem,calc(100vw-1.5rem))] rounded-[1.5rem] bg-surface p-4 text-ink shadow-2xl ring-1 ring-line transition-[left,top] duration-300 ease-out motion-reduce:transition-none"
        style={cardStyle}
      >
        <div className="flex items-center justify-between gap-3">
          <span className="rounded-full bg-lime-soft px-2.5 py-0.5 text-xs font-semibold text-lime-text">
            {inExtra ? `More · ${count}` : count}
          </span>
          {atCheckpoint || isLast ? null : (
            <button type="button" onClick={onFinish} className="rounded-full px-1 text-xs font-medium text-ink-muted underline-offset-4 outline-lime hover:text-ink hover:underline focus-visible:outline-2">
              Skip tour
            </button>
          )}
        </div>

        <h2 id="tour-title" className="mt-3 text-base font-semibold">
          {step.title}
        </h2>
        <p id="tour-body" className="mt-1 text-sm leading-relaxed text-ink-muted">
          {step.body}
        </p>

        {atCheckpoint ? (
          <p className="mt-3 text-sm text-ink">That&apos;s the main features. Want a quick look at the rest?</p>
        ) : null}

        <div className="mt-4 flex items-center justify-between gap-2">
          {index > 0 && !atCheckpoint ? (
            <Button variant="ghost" size="sm" onClick={back}>
              Back
            </Button>
          ) : (
            <span />
          )}
          {atCheckpoint ? (
            <div className="flex gap-2">
              <Button variant="secondary" size="sm" onClick={onFinish}>
                Skip
              </Button>
              <Button variant="primary" size="sm" onClick={next} autoFocus data-tour-primary>
                Show me the rest
              </Button>
            </div>
          ) : (
            <Button variant="primary" size="sm" onClick={next} autoFocus data-tour-primary>
              {isLast ? "Done" : "Next"}
            </Button>
          )}
        </div>
      </div>
    </dialog>
  );
}

/** A rounded rectangle, for cutting the hole in the dimmed layer. */
function roundedRect(x: number, y: number, w: number, h: number, r: number): string {
  return `M ${x + r} ${y} H ${x + w - r} A ${r} ${r} 0 0 1 ${x + w} ${y + r} V ${y + h - r} A ${r} ${r} 0 0 1 ${x + w - r} ${y + h} H ${x + r} A ${r} ${r} 0 0 1 ${x} ${y + h - r} V ${y + r} A ${r} ${r} 0 0 1 ${x + r} ${y} Z`;
}

/** Lit ring around the feature, the hole for it, and the card beside it where there's room. */
function place(
  rect: DOMRect | null,
  card: { w: number; h: number },
): { spot: CSSProperties | null; hole: string; cardStyle: CSSProperties } {
  const vw = typeof window === "undefined" ? 1024 : window.innerWidth;
  const vh = typeof window === "undefined" ? 768 : window.innerHeight;
  const screen = `M 0 0 H ${vw} V ${vh} H 0 Z`;

  if (!rect) {
    // Feature not on screen: dim everything and centre the card.
    return {
      spot: null,
      hole: `path(evenodd, "${screen} ${roundedRect(vw / 2, vh / 2, 0.01, 0.01, 0)}")`,
      cardStyle: { left: (vw - card.w) / 2, top: (vh - card.h) / 2 },
    };
  }

  const x = rect.left - PAD;
  const y = rect.top - PAD;
  const w = rect.width + PAD * 2;
  const h = rect.height + PAD * 2;
  const r = Math.min(h / 2, w / 2, 22);
  const spot: CSSProperties = {
    left: x,
    top: y,
    width: w,
    height: h,
    borderRadius: r,
    boxShadow: "0 0 0 2px var(--color-lime), 0 0 28px 6px rgb(198 244 50 / 0.5)",
  };
  const hole = `path(evenodd, "${screen} ${roundedRect(x, y, w, h, r)}")`;
  const clampX = (v: number) => Math.min(Math.max(v, EDGE), vw - card.w - EDGE);
  const clampY = (v: number) => Math.min(Math.max(v, EDGE), vh - card.h - EDGE);
  const right = vw - (x + w);
  const below = vh - (y + h);

  let left: number;
  let top: number;
  if (right >= card.w + GAP + EDGE && x < vw / 2) {
    // Desktop sidebar: to the right of the item.
    left = x + w + GAP;
    top = clampY(y + h / 2 - card.h / 2);
  } else if (y >= card.h + GAP + EDGE && (y > below || below < card.h + GAP + EDGE)) {
    // Phone tab bar and More sheet: above.
    left = clampX(x + w / 2 - card.w / 2);
    top = y - GAP - card.h;
  } else if (below >= card.h + GAP + EDGE) {
    // Phone header bell: below.
    left = clampX(x + w / 2 - card.w / 2);
    top = y + h + GAP;
  } else {
    left = clampX(x - GAP - card.w);
    top = clampY(y + h / 2 - card.h / 2);
  }
  return { spot, hole, cardStyle: { left, top } };
}
