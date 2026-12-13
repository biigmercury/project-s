"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Ellipsis, X } from "lucide-react";
import { cn } from "@/lib/cn";
import { NavBadge } from "./nav-badge";
import { isActivePath, NOTIFICATIONS_ITEM, type NavItem } from "./nav-items";

/** Phone bar overflow: the destinations that don't fit, in a bottom sheet. */
export function MoreMenu({ items, pathname }: { items: NavItem[]; pathname: string }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const active = items.some((i) => isActivePath(pathname, i.href)) || pathname.startsWith("/notifications");

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);


  // Rendered as the bar's last <li>; grows like any active tab when a page inside it is open.
  return (
    <li className={cn("flex min-w-0", active ? "flex-[2.2]" : "flex-1")}>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={active ? undefined : "More"}
        onClick={() => setOpen(true)}
        className={cn(
          "relative flex h-12 min-w-0 flex-1 items-center justify-center gap-3 rounded-full px-2 text-[13px] font-semibold whitespace-nowrap transition-all duration-300 ease-out",
          active ? "glass-lens" : "text-ink-muted hover:bg-surface-3/70 hover:text-ink",
        )}
      >
        <Ellipsis className="size-5 shrink-0" aria-hidden />
        {active ? <span className="truncate">More</span> : null}
      </button>
      <dialog
        ref={ref}
        aria-label="More pages"
        onClose={() => setOpen(false)}
        onClick={(e) => e.target === e.currentTarget && setOpen(false)}
        className="m-0 mt-auto w-full max-w-none bg-transparent p-3 pb-[max(1rem,env(safe-area-inset-bottom))] backdrop:bg-black/40"
      >
        <div className="glass mx-auto max-w-sm rounded-[1.75rem] p-2">
          <div className="flex items-center justify-between px-3 py-1.5">
            <span className="text-sm font-medium">More</span>
            <button type="button" aria-label="Close" onClick={() => setOpen(false)} className="flex size-9 items-center justify-center rounded-full text-ink-muted hover:bg-surface-3">
              <X className="size-4" aria-hidden />
            </button>
          </div>
          <ul className="grid grid-cols-3 gap-1">
            {[...items, NOTIFICATIONS_ITEM].map((item) => {
              const Icon = item.icon;
              const on = isActivePath(pathname, item.href);
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    aria-current={on ? "page" : undefined}
                    onClick={() => setOpen(false)}
                    className={cn(
                      "flex h-20 flex-col items-center justify-center gap-1.5 rounded-2xl text-xs font-medium",
                      on ? "glass-lens" : "text-ink-muted hover:bg-surface-3/70 hover:text-ink",
                    )}
                  >
                    <span className="relative">
                      <Icon className="size-5" aria-hidden />
                      <NavBadge item={item} className="absolute -top-2 -right-3" />
                    </span>
                    {item.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      </dialog>
    </li>
  );
}
