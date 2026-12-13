"use client";

import { useEffect, type CSSProperties, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Building2, Lock } from "lucide-react";
import { API_MODE } from "@/lib/api";
import { isApiError } from "@/lib/api/errors";
import { signInHref } from "@/lib/session/auth-redirect";
import { routePermission } from "@/lib/session/permissions";
import { cn } from "@/lib/cn";
import {
  SessionProvider,
  useCurrentUser,
  useSessionState,
  useWorkspace,
} from "@/lib/session/session-context";
import { EmptyState, ErrorState } from "@/components/ui/states";
import { MockDevPanel } from "@/components/dev/mock-dev-panel";
import { useLiveUpdates } from "@/features/live/use-live-updates";
import { NotificationBell, NotificationPinger } from "@/components/notifications/notification-bell";
import { KeyboardShortcuts } from "@/components/shell/keyboard-shortcuts";
import { registerServiceWorker } from "@/lib/pwa/push";
import { BrandMark } from "./brand-mark";
import { NavBadge } from "./nav-badge";
import { Sidebar, SIDEBAR_WIDTH } from "./sidebar";
import { useSidebarCollapsed } from "./use-sidebar-collapsed";
import { ShellSkeleton } from "./shell-skeleton";
import { isActivePath, MOBILE_BAR_SLOTS, NAV_ITEMS, type NavItem } from "./nav-items";
import { MoreMenu } from "./more-menu";
import { SignOutButton, UserMenu } from "./user-menu";
import { WorkspaceSwitcher } from "./workspace-switcher";

export function AppShell({ children }: { children: ReactNode }) {
  const state = useSessionState();

  const signedOut =
    state.status === "error" && isApiError(state.error) && state.error.status === 401;

  if (state.status === "loading" || signedOut) {
    return (
      <>
        {signedOut ? <RedirectToSignIn /> : null}
        <ShellSkeleton label={signedOut ? "Taking you to sign in…" : "Loading your workspace…"} />
      </>
    );
  }

  if (state.status === "error") {
    return (
      <div className="mx-auto flex min-h-dvh max-w-lg items-center px-4">
        <ErrorState
          className="w-full"
          title="Couldn't load your account"
          error={state.error}
          onRetry={state.retry}
        />
        {API_MODE === "mock" ? <MockDevPanel /> : null}
      </div>
    );
  }

  if (state.status === "no-workspace") {
    return (
      <div className="mx-auto flex min-h-dvh max-w-lg items-center px-4">
        <EmptyState
          className="w-full"
          icon={Building2}
          title="No workspace yet"
          description={`${state.user.name}, you aren't a member of any business workspace. Ask a business owner to invite you.`}
          action={<SignOutButton className="w-full max-w-48" />}
        />
        {API_MODE === "mock" ? <MockDevPanel /> : null}
      </div>
    );
  }

  return (
    <SessionProvider value={state.value}>
      <ShellLayout>{children}</ShellLayout>
    </SessionProvider>
  );
}

function ShellLayout({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const user = useCurrentUser();
  const { roleName, can, businessId, businessName } = useWorkspace();
  const items = NAV_ITEMS.filter((item) => !item.permission || can(item.permission));
  const needed = routePermission(pathname);
  const blocked = needed !== null && !can(needed);
  useLiveUpdates(businessId);
  // The service worker shows push pings and opens the chat when one is tapped.
  useEffect(() => {
    void registerServiceWorker();
  }, []);
  // Conversation detail uses the full mobile height for the chat composer.
  const hideBottomNav = pathname.startsWith("/conversations/");
  const [collapsed] = useSidebarCollapsed();

  return (
    // No left padding on this wrapper: the header runs edge to edge, and the
    // header content and <main> leave room for the rail themselves.
    // --sidebar-w: main leaves room for the desktop sidebar, open or collapsed.
    <div
      className="min-h-dvh"
      style={{ "--sidebar-w": collapsed ? SIDEBAR_WIDTH.collapsed : SIDEBAR_WIDTH.open } as CSSProperties}
    >
      <a
        href="#main"
        className="sr-only z-50 rounded-full bg-lime px-4 py-2 font-medium text-on-lime focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        Skip to content
      </a>

      {/* Desktop: floating glass sidebar */}
      <Sidebar items={items} pathname={pathname} />

      {/* Phones: glass header, full width; content blurs underneath as it scrolls.
          Desktop has the business, notifications and account in the sidebar instead. */}
      <header className="glass-bar sticky top-0 z-20 md:hidden">
        <div className="flex h-14 items-center gap-3 px-4">
          <Link href="/dashboard" aria-label="Home" className="shrink-0">
            <BrandMark className="size-8" />
          </Link>
          <div className="min-w-0 flex-1">
            <WorkspaceSwitcher />
          </div>
          <NotificationBell />
          <UserMenu user={user} roleName={roleName} businessName={businessName} />
        </div>
      </header>

      {/* key: remount page state when the tenant changes so nothing from the old tenant lingers */}
      <main
        id="main"
        key={businessId}
        tabIndex={-1}
        className={cn(
          "px-4 transition-[padding] duration-300 ease-out md:pr-8 md:pl-[calc(var(--sidebar-w)+3rem)]",
          // The conversation screen gives every spare pixel to the chat.
          hideBottomNav ? "pt-3 pb-3 md:pt-4 md:pb-4" : "pt-5 pb-32 md:pt-8 md:pb-10",
        )}
      >
        {blocked ? (
          <EmptyState
            className="mx-auto max-w-lg"
            icon={Lock}
            title="You don't have access to this page"
            description={`Your role here is ${roleName}. Ask the business owner if you need it.`}
            action={
              <Link href="/dashboard" className="font-medium text-ink underline underline-offset-4">
                Back to leads
              </Link>
            }
          />
        ) : (
          children
        )}
      </main>

      {/* Phones: floating glass tab bar. Icons only; the current page also shows its name. */}
      {hideBottomNav ? null : (
        <nav
          aria-label="Main"
          className="fixed inset-x-0 bottom-0 z-30 flex justify-center px-3 pb-[max(1rem,env(safe-area-inset-bottom))] md:hidden"
        >
          <ul className="glass flex w-full max-w-sm items-center gap-1 rounded-full p-1.5">
            {(items.length > MOBILE_BAR_SLOTS ? items.slice(0, MOBILE_BAR_SLOTS - 1) : items).map((item) => {
              const active = isActivePath(pathname, item.href);
              return (
                <li key={item.href} className={cn("flex min-w-0", active ? "flex-[2.2]" : "flex-1")}>
                  <BottomLink item={item} active={active} />
                </li>
              );
            })}
            {items.length > MOBILE_BAR_SLOTS ? (
              <MoreMenu items={items.slice(MOBILE_BAR_SLOTS - 1)} pathname={pathname} />
            ) : null}
          </ul>
        </nav>
      )}

      <NotificationPinger />
      <KeyboardShortcuts />
      {API_MODE === "mock" ? <MockDevPanel /> : null}
    </div>
  );
}

/** Session expired or never existed: go to sign-in and come back here afterwards. */
function RedirectToSignIn() {
  const router = useRouter();
  useEffect(() => {
    const { pathname, search } = window.location;
    router.replace(signInHref(`${pathname}${search}`));
  }, [router]);
  return null;
}

function BottomLink({ item, active }: { item: NavItem; active: boolean }) {
  const Icon = item.icon;
  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      aria-label={active ? undefined : item.label}
      className={cn(
        "relative flex h-12 min-w-0 flex-1 items-center justify-center gap-3 rounded-full px-2 text-[13px] font-semibold whitespace-nowrap transition-all duration-300 ease-out",
        active ? "glass-lens" : "text-ink-muted hover:bg-surface-3/70 hover:text-ink",
      )}
    >
      <span className="relative shrink-0">
        <Icon className="size-5" aria-hidden />
        <NavBadge item={item} className="absolute -top-2 -right-3" />
      </span>
      {active ? <span className="truncate">{item.label}</span> : null}
    </Link>
  );
}
