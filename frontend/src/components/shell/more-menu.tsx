"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { X } from "lucide-react";
import { cn } from "@/lib/cn";
import { NavBadge } from "./nav-badge";
import { isActivePath, NOTIFICATIONS_ITEM, type NavItem } from "./nav-items";

/** Phone bar overflow: the pages that don't fit, in a glass bottom sheet, names under icons. */
export function MoreSheet({
  open,
  onClose,
  items,
  pathname,
}: {
  open: boolean;
  onClose: () => void;
  items: NavItem[];
  pathname: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-label="More pages"
      onClose={onClose}
      onClick={(e) => e.target === e.currentTarget && onClose()}
      className="sheet-enter m-0 mt-auto w-full max-w-none bg-transparent p-3 pb-[max(1rem,env(safe-area-inset-bottom))] backdrop:bg-black/40"
    >
      {/* The sheet sits over a dimmed page, so its glass reads dark: text and icons are white. */}
      <div className="glass-liquid mx-auto max-w-sm rounded-[1.75rem] p-2 text-white">
        <div className="flex items-center justify-between px-3 py-1.5">
          <span className="text-sm font-medium text-white">More</span>
          <button type="button" aria-label="Close" onClick={onClose} className="flex size-9 items-center justify-center rounded-full text-white/80 hover:bg-white/15 hover:text-white">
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
                  data-tour={item.href}
                  aria-current={on ? "page" : undefined}
                  onClick={onClose}
                  className={cn(
                    "flex h-20 flex-col items-center justify-center gap-1.5 rounded-2xl text-xs font-medium",
                    on ? "glass-lens" : "text-white hover:bg-white/15",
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
  );
}
