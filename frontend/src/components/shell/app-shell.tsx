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
import { Sidebar, SIDEBAR_WIDTH } from "./sidebar";
import { useSidebarCollapsed } from "./use-sidebar-collapsed";
import { ShellSkeleton } from "./shell-skeleton";
import { NAV_ITEMS, splitForMobile } from "./nav-items";
import { GlassTabBar } from "./glass-tab-bar";
import { ProductTour } from "@/components/onboarding/product-tour";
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
  const { bar, more } = splitForMobile(items);
  const mobileNav = { items: bar, overflow: more };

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

      {/* Phones: liquid-glass tab bar with a notch under the current tab. */}
      {hideBottomNav ? null : (
        <nav
          aria-label="Main"
          className="fixed inset-x-0 bottom-0 z-30 flex justify-center px-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:hidden"
        >
          <GlassTabBar {...mobileNav} pathname={pathname} />
        </nav>
      )}

      <ProductTour bar={bar} more={more} />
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
