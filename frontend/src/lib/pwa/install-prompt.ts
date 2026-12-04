"use client";

import { useCallback, useSyncExternalStore } from "react";

/**
 * "Install app" support (the app is a PWA: see app/manifest.ts).
 *
 * Chrome, Edge and Android fire `beforeinstallprompt` once the page is
 * installable; we keep the event so a button can open the browser's install
 * dialog later. Safari has no such event: iPhone/iPad users add the app from
 * the Share menu, Mac users from File → Add to Dock, so we show those steps.
 *
 * The listeners are registered when this module first loads (it's imported by
 * the root Providers), because the event can fire before the dashboard mounts.
 */

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

/** How this browser installs apps, or null when it can't (or already did). */
export type InstallMethod = "prompt" | "ios" | "mac-safari" | null;

let deferredPrompt: BeforeInstallPromptEvent | null = null;
let installedThisSession = false;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((listener) => listener());
}

if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (event) => {
    // Stop the browser's own mini-infobar; our card offers the install instead.
    event.preventDefault();
    deferredPrompt = event as BeforeInstallPromptEvent;
    emit();
  });
  window.addEventListener("appinstalled", () => {
    deferredPrompt = null;
    installedThisSession = true;
    emit();
  });
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  const standalone = window.matchMedia("(display-mode: standalone)");
  standalone.addEventListener("change", listener);
  return () => {
    listeners.delete(listener);
    standalone.removeEventListener("change", listener);
  };
}

/** True when the page is already running as the installed app. */
function isStandalone(): boolean {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

export function detectInstallMethod(env: {
  userAgent: string;
  maxTouchPoints: number;
  standalone: boolean;
  hasPrompt: boolean;
  installed: boolean;
}): InstallMethod {
  if (env.standalone || env.installed) return null;
  if (env.hasPrompt) return "prompt";
  const ua = env.userAgent;
  // iPadOS reports itself as a Mac; touch support gives it away.
  const isIOS = /iPad|iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && env.maxTouchPoints > 1);
  if (isIOS) return "ios";
  const isMacSafari = /Macintosh/.test(ua) && /Safari\//.test(ua) && !/Chrome|Chromium|CriOS|Edg|OPR|Firefox|FxiOS/.test(ua);
  if (isMacSafari) return "mac-safari";
  // Chromium before its event fires, Firefox desktop, etc.: nothing to offer yet.
  return null;
}

function getMethod(): InstallMethod {
  return detectInstallMethod({
    userAgent: navigator.userAgent,
    maxTouchPoints: navigator.maxTouchPoints ?? 0,
    standalone: isStandalone(),
    hasPrompt: deferredPrompt !== null,
    installed: installedThisSession,
  });
}

/**
 * How the app can be installed here (null on the server and during hydration),
 * plus `install()`, which opens the browser's dialog when there is one.
 */
export function useInstallApp(): { method: InstallMethod; install: () => Promise<"accepted" | "dismissed" | "unavailable"> } {
  const method = useSyncExternalStore(subscribe, getMethod, () => null);

  const install = useCallback(async () => {
    const event = deferredPrompt;
    if (!event) return "unavailable" as const;
    // The event can be used once; Chrome fires a new one on a later visit.
    deferredPrompt = null;
    await event.prompt();
    const { outcome } = await event.userChoice;
    if (outcome === "accepted") installedThisSession = true;
    emit();
    return outcome;
  }, []);

  return { method, install };
}
