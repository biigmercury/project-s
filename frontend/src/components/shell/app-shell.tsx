"use client";

import { useEffect, type ReactNode } from "react";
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
import { AttentionBadge } from "./attention-badge";
import { FollowUpBadge } from "./follow-up-badge";
import { BrandMark } from "./brand-mark";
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

  return (
    // No left padding on this wrapper: the header runs edge to edge, and the
    // header content and <main> leave room for the rail themselves.
    <div className="min-h-dvh">
      <a
        href="#main"
        className="sr-only z-50 rounded-full bg-lime px-4 py-2 font-medium text-on-lime focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        Skip to content
      </a>

      {/* Desktop: floating glass rail */}
      <nav
        aria-label="Main"
        className="glass fixed top-1/2 left-4 z-30 hidden -translate-y-1/2 flex-col items-center gap-1.5 rounded-full p-1.5 md:flex"
      >
        <ul className="flex flex-col items-center gap-1.5">
          {items.map((item) => (
            <li key={item.href}>
              <RailLink item={item} active={isActivePath(pathname, item.href)} />
            </li>
          ))}
        </ul>
      </nav>

      {/* Glass header, full width: content blurs underneath as it scrolls */}
      <header className="glass-bar sticky top-0 z-20">
        <div className="flex h-14 items-center gap-3 px-4 md:pr-8 md:pl-6">
          <Link href="/dashboard" aria-label="Home" className="shrink-0 md:w-[4.5rem]">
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
          "px-4 md:pr-8 md:pl-28",
          // The conversation screen gives every spare pixel to the chat.
          hideBottomNav ? "pt-3 pb-3 md:pt-4 md:pb-4" : "pt-5 pb-32 md:pt-7 md:pb-10",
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

      {/* Mobile: floating glass bar */}
      {hideBottomNav ? null : (
        <nav
          aria-label="Main"
          className="fixed inset-x-0 bottom-0 z-30 flex justify-center px-3 pb-[max(1rem,env(safe-area-inset-bottom))] md:hidden"
        >
          <ul className="glass flex w-full max-w-sm items-stretch gap-0.5 rounded-full p-1.5">
            {(items.length > MOBILE_BAR_SLOTS ? items.slice(0, MOBILE_BAR_SLOTS - 1) : items).map((item) => (
              <li key={item.href} className="flex min-w-0 flex-1">
                <BottomLink item={item} active={isActivePath(pathname, item.href)} />
              </li>
            ))}
            {items.length > MOBILE_BAR_SLOTS ? (
              <li className="flex min-w-0 flex-1">
                <MoreMenu items={items.slice(MOBILE_BAR_SLOTS - 1)} pathname={pathname} />
              </li>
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

function NavBadge({ item, className }: { item: NavItem; className: string }) {
  if (item.badge === "attention") return <AttentionBadge className={className} />;
  if (item.badge === "followUps") return <FollowUpBadge className={className} />;
  return null;
}

function RailLink({ item, active }: { item: NavItem; active: boolean }) {
  const Icon = item.icon;
  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "group relative flex size-12 items-center justify-center rounded-full transition-colors",
        active ? "bg-lime text-on-lime shadow-sm" : "text-ink-muted hover:bg-surface-3/70 hover:text-ink",
      )}
    >
      <Icon className="size-5" aria-hidden />
      {/* Label: always in the accessibility tree (opacity doesn't hide it); shown as a tooltip on hover and keyboard focus. */}
      <span
        className={cn(
          "pointer-events-none absolute top-1/2 left-full ml-4 -translate-x-1 -translate-y-1/2 rounded-full border border-line-strong bg-surface-2 px-3 py-1.5 text-xs font-medium whitespace-nowrap text-ink opacity-0 shadow-xl transition",
          "group-hover:translate-x-0 group-hover:opacity-100 group-focus-visible:translate-x-0 group-focus-visible:opacity-100",
        )}
      >
        {item.label}
      </span>
      <NavBadge item={item} className="absolute -top-1 -right-1" />
    </Link>
  );
}

function BottomLink({ item, active }: { item: NavItem; active: boolean }) {
  const Icon = item.icon;
  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      className={cn(
        // Icon over a small label, so four destinations fit a phone's width.
        "relative flex h-12 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-full px-1 text-[11px] font-medium tracking-tight whitespace-nowrap transition-colors",
        active ? "bg-lime text-on-lime shadow-sm" : "text-ink-muted hover:bg-surface-3/70 hover:text-ink",
      )}
    >
      <span className="relative">
        <Icon className="size-5" aria-hidden />
        <NavBadge item={item} className="absolute -top-2 -right-3" />
      </span>
      {item.label}
    </Link>
  );
}
