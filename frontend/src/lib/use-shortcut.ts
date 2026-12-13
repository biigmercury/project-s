"use client";

import { useEffect, useRef } from "react";

/** True while the user is typing, so single-key shortcuts don't steal letters. */
function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  const tag = target.tagName;
  if (tag === "TEXTAREA" || tag === "SELECT") return true;
  if (tag !== "INPUT") return false;
  const type = (target as HTMLInputElement).type;
  return !["checkbox", "radio", "button", "submit", "reset", "range", "color"].includes(type);
}

/** A modal or sheet is open: page shortcuts pause until it closes. */
function dialogOpen(): boolean {
  return Boolean(document.querySelector("dialog[open], [role='dialog'][aria-modal='true']"));
}

/**
 * Desktop single-key shortcut (`/`, `j`, `?`…). Ignored while typing, with
 * Ctrl/Cmd/Alt held, or while a dialog is open.
 */
export function useShortcut(key: string, handler: (event: KeyboardEvent) => void, enabled = true) {
  const latest = useRef(handler);
  useEffect(() => {
    latest.current = handler;
  });

  useEffect(() => {
    if (!enabled) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== key || event.defaultPrevented || event.repeat) return;
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (isTyping(event.target) || dialogOpen()) return;
      event.preventDefault();
      latest.current(event);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [key, enabled]);
}

/** The page's main search box, focused by `/`. */
export const SEARCH_SHORTCUT_ATTR = "data-shortcut-search";

/** Moves focus to the next/previous element matching `selector` (j/k lists). */
export function moveFocus(selector: string, step: 1 | -1) {
  const items = Array.from(document.querySelectorAll<HTMLElement>(selector));
  if (!items.length) return;
  const current = items.findIndex((el) => el === document.activeElement || el.contains(document.activeElement));
  const next = current === -1 ? (step === 1 ? 0 : items.length - 1) : Math.min(Math.max(current + step, 0), items.length - 1);
  items[next].focus();
  items[next].scrollIntoView({ block: "nearest", inline: "nearest", behavior: "smooth" });
}
