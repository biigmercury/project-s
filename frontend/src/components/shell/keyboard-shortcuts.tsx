"use client";

import { useState } from "react";
import { Modal } from "@/components/ui/modal";
import { SEARCH_SHORTCUT_ATTR, useShortcut } from "@/lib/use-shortcut";

const SHORTCUTS: { keys: string[]; what: string; where: string }[] = [
  { keys: ["/"], what: "Search", where: "Leads, Contacts" },
  { keys: ["j", "k"], what: "Next / previous lead", where: "Leads" },
  { keys: ["Enter"], what: "Open the selected lead", where: "Leads" },
  { keys: ["t"], what: "Take over the chat", where: "A conversation" },
  { keys: ["["], what: "Collapse or open the sidebar", where: "Anywhere" },
  { keys: ["?"], what: "Show these shortcuts", where: "Anywhere" },
];

/** App-wide `/` (focus search) and `?` (this list). Page shortcuts live with their pages. */
export function KeyboardShortcuts() {
  const [open, setOpen] = useState(false);

  useShortcut("/", () => {
    const input = document.querySelector<HTMLInputElement>(`[${SEARCH_SHORTCUT_ATTR}]`);
    input?.focus();
    input?.select();
  });
  useShortcut("?", () => setOpen(true));

  return (
    <Modal open={open} title="Keyboard shortcuts" description="On a computer. They pause while you're typing." onClose={() => setOpen(false)}>
      <dl className="divide-y divide-line">
        {SHORTCUTS.map((s) => (
          <div key={s.what} className="flex items-center justify-between gap-4 py-2.5">
            <dt className="text-sm">
              {s.what}
              <span className="block text-xs text-ink-subtle">{s.where}</span>
            </dt>
            <dd className="flex shrink-0 gap-1">
              {s.keys.map((k) => (
                <kbd key={k} className="min-w-7 rounded-lg border border-line-strong bg-surface-3 px-2 py-0.5 text-center font-mono text-xs">
                  {k}
                </kbd>
              ))}
            </dd>
          </div>
        ))}
      </dl>
    </Modal>
  );
}
