"use client";

import { useState } from "react";
import { Download, Share, X } from "lucide-react";
import { useInstallApp } from "@/lib/pwa/install-prompt";
import { useLocalStorage } from "@/lib/use-local-storage";
import { useNow } from "@/lib/use-now";
import { cn } from "@/lib/cn";
import { BrandMark } from "./brand-mark";

const DISMISS_KEY = "aba.install-card-dismissed-at";
/** "Not now" hides the card for two weeks, then it may come back. */
const DISMISS_FOR_MS = 14 * 24 * 60 * 60 * 1000;

/**
 * Invites the user to install the dashboard as an app on this device, so it
 * opens from the home screen, dock or Start menu instead of a browser tab.
 * Renders nothing when the browser can't install apps or it's already installed.
 */
export function InstallAppCard() {
  const { method, install } = useInstallApp();
  const [dismissedAt, setDismissedAt] = useLocalStorage(DISMISS_KEY);
  const now = useNow(60_000);
  const [showSteps, setShowSteps] = useState(false);
  const [installing, setInstalling] = useState(false);

  const dismissed = dismissedAt !== null && now.getTime() - Number(dismissedAt) < DISMISS_FOR_MS;
  if (!method || dismissed) return null;

  async function onInstall() {
    if (method !== "prompt") {
      setShowSteps(true);
      return;
    }
    setInstalling(true);
    try {
      await install();
    } finally {
      setInstalling(false);
    }
  }

  return (
    <section
      aria-labelledby="install-app-title"
      className="glass relative flex flex-col gap-3 overflow-hidden rounded-[1.75rem] p-4 sm:flex-row sm:items-center sm:gap-4 sm:py-3 sm:pr-3"
    >
      {/* Lime accent: a soft glow from the left edge. */}
      <span
        aria-hidden
        className="pointer-events-none absolute inset-y-0 left-0 w-3/5 bg-[radial-gradient(80%_130%_at_0%_50%,rgb(198_244_50/0.28),transparent_72%)]"
      />
      <div className="relative flex min-w-0 flex-1 items-start gap-3 pr-8 sm:items-center sm:pr-0">
        <BrandMark className="size-10 shrink-0 drop-shadow-[0_6px_10px_rgb(120_160_0/0.35)]" />
        <div className="min-w-0">
          <h2 id="install-app-title" className="text-[15px] leading-tight font-medium">
            Install the app
          </h2>
          <p className="mt-0.5 text-[13px] text-ink-muted">
            Open your workspace in one tap from your phone, tablet or laptop, without going to Chrome or another browser
            every time.
          </p>
          {showSteps ? (
            <p role="status" className="mt-1.5 text-[13px] font-medium text-ink">
              {method === "ios" ? (
                <>
                  Tap the <Share className="inline size-3.5 align-[-2px]" aria-hidden /> Share button in your browser,
                  then <span className="whitespace-nowrap">Add to Home Screen</span>.
                </>
              ) : (
                <>In Safari&apos;s menu bar, choose File, then Add to Dock.</>
              )}
            </p>
          ) : null}
        </div>
      </div>

      {/* Once the Safari steps are showing, the button has nothing more to do. */}
      <div className={cn("relative flex items-center gap-2 sm:shrink-0", showSteps && "hidden")}>
        <button
          type="button"
          onClick={onInstall}
          disabled={installing}
          className="inline-flex h-10 grow items-center justify-center gap-2 rounded-full bg-lime px-5 text-sm font-medium text-on-lime transition-colors hover:bg-lime-strong disabled:opacity-60 sm:grow-0"
        >
          <Download className="size-4" aria-hidden />
          Install app
        </button>
      </div>

      <button
        type="button"
        onClick={() => setDismissedAt(String(Date.now()))}
        aria-label="Not now"
        title="Not now"
        className="absolute top-3 right-3 flex size-8 items-center justify-center rounded-full text-ink-muted transition-colors hover:bg-surface-3 hover:text-ink sm:static sm:order-last"
      >
        <X className="size-4" aria-hidden />
      </button>
    </section>
  );
}
