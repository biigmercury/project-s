"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Bell, Ellipsis, X } from "lucide-react";
import { cn } from "@/lib/cn";
import { isActivePath, type NavItem } from "./nav-items";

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


  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(true)}
        className={cn(
          "relative flex h-12 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-full px-1 text-[11px] font-medium tracking-tight whitespace-nowrap transition-colors",
          active ? "bg-lime text-on-lime shadow-sm" : "text-ink-muted hover:bg-surface-3/70 hover:text-ink",
        )}
      >
        <Ellipsis className="size-5" aria-hidden />
        More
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
            {[...items, { href: "/notifications", label: "Notifications", icon: Bell } as NavItem].map((item) => {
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
                      on ? "bg-lime text-on-lime" : "text-ink-muted hover:bg-surface-3/70 hover:text-ink",
                    )}
                  >
                    <Icon className="size-5" aria-hidden />
                    {item.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      </dialog>
    </>
  );
}
