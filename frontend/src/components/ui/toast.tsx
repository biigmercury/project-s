"use client";

import { useEffect, useSyncExternalStore } from "react";
import { AlertTriangle, Info, Undo2, X } from "lucide-react";
import { cn } from "@/lib/cn";
import { SuccessCheck } from "./motion";

/**
 * One toast style for the whole app: "Saved", "Sent", "Cancelled", with Undo
 * where an action can be reversed. Call `toast(...)` from anywhere (mutation
 * callbacks included); <Toaster /> is mounted once in Providers.
 */
export type ToastTone = "success" | "error" | "info";

export interface ToastInput {
  text: string;
  tone?: ToastTone;
  /** Shown as a button; runs once and closes the toast. */
  action?: { label: string; onClick: () => void; undo?: boolean };
  /** ms; errors stay longer by default. */
  duration?: number;
}

interface ToastItem extends Required<Pick<ToastInput, "text" | "tone">> {
  id: number;
  action?: ToastInput["action"];
  duration: number;
  /** Playing its exit animation; removed right after. */
  leaving?: boolean;
}

const MAX = 3;
/** The toast column; the "needs a person" card portals in here too. */
export const TOAST_REGION_ID = "toast-region";
let items: ToastItem[] = [];
let nextId = 1;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function toast(input: ToastInput | string): number {
  const t = typeof input === "string" ? { text: input } : input;
  const tone = t.tone ?? "success";
  const item: ToastItem = {
    id: nextId++,
    text: t.text,
    tone,
    action: t.action,
    duration: t.duration ?? (tone === "error" ? 8000 : t.action ? 8000 : 4000),
  };
  items = [...items, item].slice(-MAX);
  emit();
  return item.id;
}

const EXIT_MS = 200;

/** Slides the toast out, then removes it. */
export function dismissToast(id: number) {
  if (!items.some((t) => t.id === id && !t.leaving)) return;
  items = items.map((t) => (t.id === id ? { ...t, leaving: true } : t));
  emit();
  setTimeout(() => {
    items = items.filter((t) => t.id !== id);
    emit();
  }, EXIT_MS);
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
const getSnapshot = () => items;
const EMPTY: ToastItem[] = [];

export function Toaster() {
  const list = useSyncExternalStore(subscribe, getSnapshot, () => EMPTY);
  return (
    // Above the phone nav bar; bottom-right on desktop. Always mounted so screen readers announce new toasts.
    <div
      id={TOAST_REGION_ID}
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 bottom-24 z-50 flex flex-col items-center gap-2 px-3 md:inset-x-auto md:right-6 md:bottom-6 md:items-end"
    >
      {list.map((t) => (
        <ToastRow key={t.id} item={t} />
      ))}
    </div>
  );
}

function ToastRow({ item }: { item: ToastItem }) {
  useEffect(() => {
    const timer = setTimeout(() => dismissToast(item.id), item.duration);
    return () => clearTimeout(timer);
  }, [item.id, item.duration]);

  const Icon = item.tone === "error" ? AlertTriangle : Info;
  return (
    <div
      role={item.tone === "error" ? "alert" : "status"}
      className={cn(
        "glass pointer-events-auto flex w-full max-w-sm items-center gap-3 rounded-full py-1.5 pr-1.5 pl-4 text-sm shadow-xl",
        item.leaving ? "animate-toast-out" : "animate-toast-in",
      )}
    >
      {item.tone === "success" ? (
        <SuccessCheck />
      ) : (
        <Icon className={cn("size-4 shrink-0", item.tone === "error" ? "text-danger-text" : "text-ink-muted")} aria-hidden />
      )}
      <p className="min-w-0 flex-1 py-1.5">{item.text}</p>
      {item.action ? (
        <button
          type="button"
          onClick={() => {
            dismissToast(item.id);
            item.action?.onClick();
          }}
          className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 font-medium hover:bg-surface-3"
        >
          {item.action.undo ? <Undo2 className="size-4" aria-hidden /> : null}
          {item.action.label}
        </button>
      ) : null}
      <button
        type="button"
        onClick={() => dismissToast(item.id)}
        aria-label="Dismiss"
        className="flex size-8 shrink-0 items-center justify-center rounded-full text-ink-muted hover:bg-surface-3 hover:text-ink"
      >
        <X className="size-4" aria-hidden />
      </button>
    </div>
  );
}
