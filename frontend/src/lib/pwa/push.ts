"use client";

import { api } from "@/lib/api";

/**
 * Web push for "needs a person" pings (PRD v4). Android and desktop browsers
 * support it in the browser; iPhone only once the app is on the home screen.
 */

export type PushSupport = "supported" | "needs-install" | "unsupported";

export function pushSupport(): PushSupport {
  if (typeof window === "undefined") return "unsupported";
  const hasApis = "serviceWorker" in navigator && "Notification" in window;
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
  if (ios && !standalone) return "needs-install";
  return hasApis ? "supported" : "unsupported";
}

export function notificationPermission(): NotificationPermission | "unsupported" {
  return typeof window !== "undefined" && "Notification" in window ? Notification.permission : "unsupported";
}

let registration: Promise<ServiceWorkerRegistration | null> | null = null;

export function registerServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) return Promise.resolve(null);
  registration ??= navigator.serviceWorker.register("/sw.js").catch(() => null);
  return registration;
}

function keyToBytes(base64: string): Uint8Array<ArrayBuffer> {
  const padded = `${base64}${"=".repeat((4 - (base64.length % 4)) % 4)}`.replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(padded);
  const bytes = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

/**
 * Asks for permission (must follow a tap), then subscribes this device when
 * the backend has push keys. Without keys, pings still show as browser
 * notifications while the app is open.
 */
export async function enablePush(): Promise<NotificationPermission | "unsupported"> {
  if (notificationPermission() === "unsupported") return "unsupported";
  const permission = await Notification.requestPermission();
  if (permission !== "granted") return permission;
  const reg = await registerServiceWorker();
  const key = await api.getPushPublicKey().catch(() => null);
  if (reg && key && "pushManager" in reg) {
    const existing = await reg.pushManager.getSubscription();
    const subscription = existing ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyToBytes(key) }));
    await api.savePushSubscription(subscription.toJSON());
  }
  return permission;
}

/** Shows a system notification from the page (used while the app is open but hidden). */
export async function showLocalNotification(title: string, body: string, url: string, tag: string) {
  if (notificationPermission() !== "granted") return;
  const reg = await registerServiceWorker();
  const options: NotificationOptions = { body, icon: "/icons/icon-192.png", tag, data: { url } };
  if (reg) await reg.showNotification(title, options);
  else new Notification(title, options);
}

/** A short two-tone chime, made in the browser (no sound file to load). */
export function playPing() {
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    [880, 1320].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = freq;
      osc.type = "sine";
      const start = ctx.currentTime + i * 0.16;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.18, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.3);
      osc.connect(gain).connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.32);
    });
    setTimeout(() => void ctx.close(), 800);
  } catch {
    // Audio blocked until the user interacts with the page; the toast still shows.
  }
}
