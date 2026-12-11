"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/cn";
import { useWorkspace } from "@/lib/session/session-context";
import type { Permission } from "@/lib/session/permissions";

const TABS: { href: string; label: string; permission: Permission }[] = [
  { href: "/settings", label: "General", permission: "settings:view" },
  { href: "/settings/team", label: "Team", permission: "members:manage" },
];

/** Settings sub-pages; a tab only shows for roles that can open it. */
export function SettingsTabs() {
  const pathname = usePathname();
  const { can } = useWorkspace();
  const tabs = TABS.filter((t) => can(t.permission));
  if (tabs.length < 2) return null;
  return (
    <nav aria-label="Settings sections" className="glass-dark inline-flex gap-1 rounded-full p-1">
      {tabs.map((t) => {
        const active = pathname === t.href;
        return (
          <Link
            key={t.href}
            href={t.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex h-9 items-center rounded-full px-4 text-sm font-medium transition-colors",
              active ? "bg-ink text-canvas" : "text-ink-muted hover:text-ink",
            )}
          >
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}
