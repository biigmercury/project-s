"use client";

import { useEffect, useId, useRef, useState } from "react";
import { ChevronDown, Compass, LogOut, Moon, Sun } from "lucide-react";
import { SwapIcon } from "@/components/ui/motion";
import { useReplayTour } from "@/components/onboarding/use-replay-tour";
import { describeError } from "@/lib/api/errors";
import { setTheme, useTheme } from "@/lib/theme";
import type { CurrentUser } from "@/lib/api/types";
import { cn } from "@/lib/cn";
import { useSignOut } from "@/features/auth/use-auth";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";

/** Header account button: who you are, your role here, and Sign out. */
export function UserMenu({
  user,
  roleName,
  businessName,
}: {
  user: CurrentUser;
  /** "Owner", "Manager", "Staff" or a custom role's name. */
  roleName: string;
  businessName: string;
}) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={`Account: ${user.name}`}
        onClick={() => setOpen((value) => !value)}
        className={cn(
          "flex items-center gap-2 rounded-full p-1 transition-colors hover:bg-surface-3 lg:pr-3",
          open && "bg-surface-3",
        )}
      >
        <Avatar name={user.name} seed={user.id} size="sm" />
        <span className="hidden text-sm font-medium lg:inline">{user.name}</span>
        <ChevronDown className="hidden size-4 text-ink-muted lg:block" aria-hidden />
      </button>

      {open ? (
        <div
          id={panelId}
          className="glass-menu absolute top-full right-0 z-40 mt-2 w-72 origin-top-right animate-menu-in space-y-4 rounded-card p-4"
        >
          <div className="flex items-center gap-3">
            <Avatar name={user.name} seed={user.id} />
            <div className="min-w-0">
              <p className="truncate font-medium">{user.name}</p>
              <p className="truncate text-xs text-ink-muted">{user.email}</p>
            </div>
          </div>
          <p className="text-xs text-ink-muted">
            {roleName} in <span className="text-ink">{businessName}</span>
          </p>
          <ThemeSwitch />
          <ReplayTourButton onDone={() => setOpen(false)} />
          <SignOutButton className="w-full" />
        </div>
      ) : null}
    </div>
  );
}

function ReplayTourButton({ onDone }: { onDone: () => void }) {
  const replay = useReplayTour();
  return (
    <button
      type="button"
      onClick={() => {
        onDone();
        replay();
      }}
      className="flex w-full items-center gap-3 rounded-full px-3 py-2 text-sm text-ink-muted transition-colors hover:bg-surface-3 hover:text-ink"
    >
      <Compass className="size-4" aria-hidden />
      Take the tour
    </button>
  );
}

/** Light is the default; dark is a per-browser preference. */
export function ThemeSwitch() {
  const theme = useTheme();
  const dark = theme === "dark";
  return (
    <button
      type="button"
      role="switch"
      aria-checked={dark}
      onClick={() => setTheme(dark ? "light" : "dark")}
      className="flex w-full items-center gap-3 rounded-2xl px-1 py-1 text-sm"
    >
      <SwapIcon swapKey={dark ? "sun" : "moon"} className="text-ink-muted">
        {dark ? <Sun className="size-4" /> : <Moon className="size-4" />}
      </SwapIcon>
      <span className="flex-1 text-left">Dark mode</span>
      <span
        aria-hidden
        className={cn(
          "relative h-6 w-10 rounded-full transition-colors",
          dark ? "bg-lime" : "bg-surface-3 ring-1 ring-inset ring-line-strong",
        )}
      >
        <span
          className={cn(
            "absolute top-1 left-1 size-4 rounded-full shadow transition-transform",
            dark ? "translate-x-4 bg-on-lime" : "bg-surface",
          )}
        />
      </span>
    </button>
  );
}

export function SignOutButton({ className }: { className?: string }) {
  const signOut = useSignOut();
  return (
    <div className={cn("space-y-2", className)}>
      <Button
        className="w-full"
        onClick={() => signOut.mutate()}
        loading={signOut.isPending}
        icon={<LogOut className="size-4" aria-hidden />}
      >
        Sign out
      </Button>
      {signOut.error ? (
        <p role="alert" className="text-xs text-danger-text">
          {describeError(signOut.error)}
        </p>
      ) : null}
    </div>
  );
}
