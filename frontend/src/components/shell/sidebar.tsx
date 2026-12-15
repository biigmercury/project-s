"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, ChevronDown, ChevronLeft, ChevronsUpDown, Compass, LogOut, Moon, Plus, Sun } from "lucide-react";
import type { BusinessMembership } from "@/lib/api/types";
import { cn } from "@/lib/cn";
import { formatPhone } from "@/lib/format";
import { setTheme, useTheme } from "@/lib/theme";
import { useShortcut } from "@/lib/use-shortcut";
import { useCurrentUser, useWorkspace } from "@/lib/session/session-context";
import { useSignOut } from "@/features/auth/use-auth";
import { useWhatsApp } from "@/features/settings/use-settings";
import { Avatar } from "@/components/ui/avatar";
import { toast } from "@/components/ui/toast";
import { NavBadge } from "./nav-badge";
import { isActivePath, NOTIFICATIONS_ITEM, type NavItem } from "./nav-items";
import { useSidebarCollapsed } from "./use-sidebar-collapsed";
import { SwapIcon } from "@/components/ui/motion";
import { AddBusinessModal } from "./workspace-switcher";
import { useReplayTour } from "@/components/onboarding/use-replay-tour";

/** Widths shared with <main>'s left padding (see app-shell). */
export const SIDEBAR_WIDTH = { open: "16.5rem", collapsed: "3.75rem" } as const;

const SECTIONS: { key: NonNullable<NavItem["section"]>; label: string }[] = [
  { key: "main", label: "Work" },
  { key: "workspace", label: "Workspace" },
];

/**
 * Desktop navigation: a floating glass sidebar. Top: the business's WhatsApp
 * profile (switch business when there's more than one). Middle: pages, grouped.
 * Bottom: dark mode, who's signed in, and sign out. Collapses to icons only.
 */
export function Sidebar({ items, pathname }: { items: NavItem[]; pathname: string }) {
  const [collapsed, setCollapsed] = useSidebarCollapsed();
  useShortcut("[", () => setCollapsed(!collapsed));
  const all = [...items, NOTIFICATIONS_ITEM];
  const navRef = useRef<HTMLElement>(null);
  const moreBelow = useMoreBelow(navRef, collapsed);

  return (
    <aside
      aria-label="Sidebar"
      style={{ width: collapsed ? SIDEBAR_WIDTH.collapsed : SIDEBAR_WIDTH.open, padding: collapsed ? "0.5rem 0.375rem" : "0.625rem" }}
      className="glass-clear fixed top-4 bottom-4 left-4 z-30 hidden flex-col rounded-[2rem] transition-[width,padding] duration-300 ease-out md:flex"
    >
      <button
        type="button"
        onClick={() => setCollapsed(!collapsed)}
        aria-label={collapsed ? "Open sidebar" : "Collapse sidebar"}
        aria-keyshortcuts="["
        title={collapsed ? "Open sidebar ([)" : "Collapse sidebar ([)"}
        className="absolute top-7 -right-3.5 z-10 flex size-7 items-center justify-center rounded-full border border-line-strong bg-surface text-ink shadow-md transition hover:scale-105"
      >
        <ChevronLeft className={cn("size-4 transition-transform duration-300", collapsed && "rotate-180")} aria-hidden />
      </button>

      <BusinessProfile collapsed={collapsed} />

      <div className="relative mt-3 flex min-h-0 flex-1 flex-col">
        <nav
          ref={navRef}
          aria-label="Main"
          style={moreBelow ? { maskImage: FADE_MASK, WebkitMaskImage: FADE_MASK } : undefined}
          // Collapsed: overflow stays visible so the hover labels can stick out, except on
          // short windows, where the icons scroll instead (labels fall back to `title`).
          className={cn(
            "min-h-0 flex-1 space-y-4",
            collapsed ? "overflow-visible [@media(max-height:780px)]:overflow-y-auto" : "-mx-1 overflow-y-auto px-1",
          )}
        >
          {SECTIONS.map((section) => {
            const sectionItems = all.filter((i) => (i.section ?? "main") === section.key);
            if (!sectionItems.length) return null;
            return (
              <div key={section.key}>
                {collapsed ? (
                  <span aria-hidden className="mx-auto mb-2 block h-px w-5 bg-line-strong" />
                ) : (
                  <p className="mb-1.5 px-3 text-[11px] font-medium tracking-[0.12em] text-ink-subtle uppercase">{section.label}</p>
                )}
                <ul className="space-y-1">
                  {sectionItems.map((item) => (
                    <li key={item.href}>
                      <SidebarLink item={item} active={isActivePath(pathname, item.href)} collapsed={collapsed} />
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </nav>
        {/* More pages below the fold: the list fades out (a mask, not a colour) and a small arrow scrolls down. */}
        <button
          type="button"
          tabIndex={-1}
          aria-label="Scroll for more pages"
          onClick={() => navRef.current?.scrollBy({ top: navRef.current.clientHeight * 0.6, behavior: "smooth" })}
          className={cn(
            // Sits on the divider line between the pages and the footer.
            "absolute top-full left-1/2 z-10 mt-3 flex size-6 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-line bg-surface text-ink-muted shadow-md transition-[opacity,color] duration-200 hover:text-ink",
            moreBelow ? "opacity-100" : "pointer-events-none opacity-0",
          )}
        >
          <ChevronDown className="size-3.5 motion-safe:animate-nudge" aria-hidden />
        </button>
      </div>

      <SidebarFooter collapsed={collapsed} />
    </aside>
  );
}

function SidebarLink({ item, active, collapsed }: { item: NavItem; active: boolean; collapsed: boolean }) {
  const Icon = item.icon;
  return (
    <Link
      href={item.href}
      data-tour={item.href}
      aria-current={active ? "page" : undefined}
      aria-label={collapsed ? item.label : undefined}
      title={collapsed ? item.label : undefined}
      className={cn(
        "group relative flex items-center gap-3 rounded-full text-sm font-medium transition-colors",
        collapsed ? "mx-auto size-10 justify-center" : "h-11 px-3",
        active ? "glass-lens" : "text-ink-muted hover:bg-surface-3/70 hover:text-ink",
      )}
    >
      <Icon className="size-[1.1rem] shrink-0" aria-hidden />
      {collapsed ? (
        <>
          <Tooltip>{item.label}</Tooltip>
          <NavBadge item={item} className="absolute -top-1 -right-1" />
        </>
      ) : (
        <>
          <span className="min-w-0 flex-1 truncate">{item.label}</span>
          <NavBadge item={item} />
        </>
      )}
    </Link>
  );
}

/** Hover/focus label for the collapsed sidebar. Stays in the accessibility tree via aria-label on the link. */
function Tooltip({ children }: { children: string }) {
  return (
    <span
      aria-hidden
      className="pointer-events-none absolute top-1/2 left-full z-20 ml-4 -translate-x-1 -translate-y-1/2 rounded-full border border-line-strong bg-surface px-3 py-1.5 text-xs font-medium whitespace-nowrap text-ink opacity-0 shadow-xl transition group-hover:translate-x-0 group-hover:opacity-100 group-focus-visible:translate-x-0 group-focus-visible:opacity-100"
    >
      {children}
    </span>
  );
}

/**
 * The connected number's WhatsApp profile (photo, name, number). With more than
 * one business, it's also the switcher; with one, a "+" adds another.
 */
function BusinessProfile({ collapsed }: { collapsed: boolean }) {
  const router = useRouter();
  const { businessId, businessName, roleName, memberships, setActiveBusiness, can } = useWorkspace();
  const wa = useWhatsApp();
  const [open, setOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const many = memberships.length > 1;

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => !rootRef.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const connected = wa.data?.status === "CONNECTED";
  const name = wa.data?.profileName || businessName;
  const phone = formatPhone(wa.data?.phone);
  const subtitle = phone ? `${phone} · ${roleName}` : roleName;

  const avatar = (
    <span className="relative shrink-0">
      <Avatar name={name} src={wa.data?.profilePhotoUrl ?? undefined} seed={businessId} size={collapsed ? "sm" : "md"} />
      {wa.data ? (
        <span
          aria-hidden
          className={cn("absolute -right-0.5 -bottom-0.5 size-3 rounded-full ring-2 ring-surface", connected ? "bg-lime-strong" : "bg-danger")}
        />
      ) : null}
    </span>
  );
  const statusLabel = wa.data ? (connected ? "WhatsApp connected" : "WhatsApp not connected") : "";

  const switchTo = (m: BusinessMembership) => {
    setOpen(false);
    if (m.id === businessId) return;
    setActiveBusiness(m.id);
    router.push("/dashboard");
    toast(`Switched to ${m.name}.`);
  };

  return (
    <div ref={rootRef} className="relative">
      {many ? (
        <button
          type="button"
          aria-haspopup="menu"
          aria-expanded={open}
          aria-label={[businessName, statusLabel, "Switch business"].filter(Boolean).join(". ")}
          onClick={() => setOpen((v) => !v)}
          className={cn(
            "group relative flex w-full items-center gap-3 rounded-[1.4rem] text-left transition-colors hover:bg-surface-3/70",
            collapsed ? "justify-center p-0.5" : "p-2",
            open && "bg-surface-3/70",
          )}
        >
          {avatar}
          {collapsed ? (
            <Tooltip>{businessName}</Tooltip>
          ) : (
            <>
              <ProfileText name={name} subtitle={subtitle} />
              <ChevronsUpDown className="size-4 shrink-0 text-ink-muted" aria-hidden />
            </>
          )}
        </button>
      ) : (
        <div className={cn("flex items-center gap-3", collapsed ? "justify-center p-0.5" : "p-2")} aria-label={[businessName, statusLabel].filter(Boolean).join(". ")}>
          {avatar}
          {collapsed ? null : (
            <>
              <ProfileText name={name} subtitle={subtitle} />
              {can("members:manage") ? (
                <button
                  type="button"
                  onClick={() => setAdding(true)}
                  aria-label="Add a business"
                  title="Add a business"
                  className="flex size-8 shrink-0 items-center justify-center rounded-full text-ink-muted hover:bg-surface-3 hover:text-ink"
                >
                  <Plus className="size-4" aria-hidden />
                </button>
              ) : null}
            </>
          )}
        </div>
      )}

      {open ? (
        <div
          role="menu"
          aria-label="Your businesses"
          className={cn(
            "glass-menu absolute z-40 w-64 animate-menu-in rounded-card p-1.5",
            collapsed ? "top-0 left-full ml-4 origin-top-left" : "top-full left-0 mt-2 origin-top",
          )}
        >
          <p className="px-2.5 pt-1.5 pb-1 text-[11px] font-medium tracking-[0.12em] text-ink-subtle uppercase">Your businesses</p>
          {memberships.map((m) => (
            <button
              key={m.id}
              type="button"
              role="menuitemradio"
              aria-checked={m.id === businessId}
              onClick={() => switchTo(m)}
              className="flex w-full items-center gap-2.5 rounded-2xl px-2.5 py-2 text-left text-sm hover:bg-surface-3/70"
            >
              <Avatar name={m.name} seed={m.id} size="sm" />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{m.name}</span>
                <span className="block truncate text-xs text-ink-muted">{m.roleName ?? m.role.charAt(0) + m.role.slice(1).toLowerCase()}</span>
              </span>
              {m.id === businessId ? <Check className="size-4 shrink-0 text-lime-text" aria-hidden /> : null}
            </button>
          ))}
          <div className="my-1 h-px bg-line" />
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              setAdding(true);
            }}
            className="flex w-full items-center gap-2.5 rounded-2xl px-2.5 py-2 text-left text-sm font-medium hover:bg-surface-3/70"
          >
            <span className="flex size-8 items-center justify-center rounded-full bg-surface-3">
              <Plus className="size-4" aria-hidden />
            </span>
            Add a business
          </button>
        </div>
      ) : null}

      {adding ? (
        <AddBusinessModal
          onClose={() => setAdding(false)}
          onCreated={(newId) => {
            setAdding(false);
            setActiveBusiness(newId);
            router.push("/onboarding");
          }}
        />
      ) : null}
    </div>
  );
}

function ProfileText({ name, subtitle }: { name: string; subtitle: string }) {
  return (
    <span className="min-w-0 flex-1">
      <span className="block truncate text-sm font-semibold">{name}</span>
      <span className="block truncate text-xs text-ink-muted">{subtitle}</span>
    </span>
  );
}

const FADE_MASK = "linear-gradient(to bottom, black calc(100% - 2.5rem), transparent)";

/** True while the nav has pages scrolled out of view below. */
function useMoreBelow(ref: React.RefObject<HTMLElement | null>, collapsed: boolean): boolean {
  const [below, setBelow] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const check = () => {
      const scrolls = getComputedStyle(el).overflowY !== "visible";
      setBelow(scrolls && el.scrollHeight - el.scrollTop - el.clientHeight > 8);
    };
    const ro = new ResizeObserver(check);
    ro.observe(el);
    el.addEventListener("scroll", check, { passive: true });
    window.addEventListener("resize", check);
    return () => {
      ro.disconnect();
      el.removeEventListener("scroll", check);
      window.removeEventListener("resize", check);
    };
  }, [ref, collapsed]);
  return below;
}

/** Dark mode, the signed-in person, and sign out. */
function SidebarFooter({ collapsed }: { collapsed: boolean }) {
  const user = useCurrentUser();
  const signOut = useSignOut();
  const dark = useTheme() === "dark";
  const replayTour = useReplayTour();

  const logout = () =>
    signOut.mutate(undefined, { onError: () => toast({ text: "Couldn't sign out. Try again.", tone: "error" }) });

  return (
    <div className={cn("mt-3 space-y-2 border-t border-line pt-3", collapsed && "mx-1.5 space-y-1.5 border-t-0 pt-0")}>
      <button
        type="button"
        onClick={replayTour}
        aria-label={collapsed ? "Take the tour" : undefined}
        className={cn(
          "group relative flex h-10 items-center gap-3 rounded-full text-sm text-ink-muted transition-colors hover:bg-surface-3/70 hover:text-ink",
          collapsed ? "mx-auto w-10 justify-center" : "w-full px-3",
        )}
      >
        <Compass className="size-[1.15rem] shrink-0" aria-hidden />
        {collapsed ? <Tooltip>Take the tour</Tooltip> : <span className="flex-1 text-left">Take the tour</span>}
      </button>
      <button
        type="button"
        role="switch"
        aria-checked={dark}
        aria-label={collapsed ? "Dark mode" : undefined}
        onClick={() => setTheme(dark ? "light" : "dark")}
        className={cn(
          "group relative flex h-10 items-center gap-3 rounded-full text-sm text-ink-muted transition-colors hover:bg-surface-3/70 hover:text-ink",
          collapsed ? "mx-auto w-10 justify-center" : "w-full px-3",
        )}
      >
        <SwapIcon swapKey={dark ? "sun" : "moon"}>
          {dark ? <Sun className="size-[1.15rem]" /> : <Moon className="size-[1.15rem]" />}
        </SwapIcon>
        {collapsed ? (
          <Tooltip>{dark ? "Dark mode: on" : "Dark mode: off"}</Tooltip>
        ) : (
          <>
            <span className="flex-1 text-left">Dark mode</span>
            <span aria-hidden className={cn("relative h-5 w-9 rounded-full transition-colors", dark ? "bg-lime" : "bg-surface-3 ring-1 ring-line-strong ring-inset")}>
              <span className={cn("absolute top-0.5 left-0.5 size-4 rounded-full shadow transition-transform", dark ? "translate-x-4 bg-on-lime" : "bg-surface")} />
            </span>
          </>
        )}
      </button>

      <div className={cn("flex items-center rounded-[1.4rem]", collapsed ? "flex-col gap-1.5" : "gap-3 bg-surface-3/50 p-2")}>
        <Avatar name={user.name} seed={user.id} size="sm" />
        {collapsed ? null : (
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-medium">{user.name}</span>
            <span className="block truncate text-xs text-ink-muted">{user.email}</span>
          </span>
        )}
        <button
          type="button"
          onClick={logout}
          disabled={signOut.isPending}
          aria-label="Sign out"
          title="Sign out"
          className="group relative flex size-10 shrink-0 items-center justify-center rounded-full text-ink-muted transition-colors hover:bg-danger-soft hover:text-danger-text disabled:opacity-50"
        >
          <LogOut className="size-4" aria-hidden />
          {collapsed ? <Tooltip>Sign out</Tooltip> : null}
        </button>
      </div>
    </div>
  );
}
