"use client";

import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown, Download } from "lucide-react";
import { describeError } from "@/lib/api/errors";
import type { LeadStatus } from "@/lib/api/types";
import { LEAD_STATUS_SHORT_LABEL } from "@/lib/domain/lead-status";
import { useWorkspace } from "@/lib/session/session-context";
import { useExportLeads } from "@/features/leads/use-export-leads";
import { Button } from "@/components/ui/button";

/**
 * CSV export (FR-14), built by the server: every lead, or only the status the
 * dashboard is filtered to; optionally with each lead's messages.
 */
export function ExportLeadsButton({ status }: { status: LeadStatus | null }) {
  const { can } = useWorkspace();
  const exportLeads = useExportLeads();
  const [showDone, setShowDone] = useState(false);
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (event: PointerEvent | KeyboardEvent) => {
      if (event instanceof KeyboardEvent ? event.key === "Escape" : !rootRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  if (!can("lead:export")) return null;
  const scope = status ? `${LEAD_STATUS_SHORT_LABEL[status]} leads` : "all leads";
  const label = exportLeads.isPending ? "Exporting…" : "Export CSV";

  function run(includeMessages: boolean) {
    setOpen(false);
    exportLeads.mutate(
      { status: status ?? undefined, includeMessages },
      {
        onSuccess: () => {
          setShowDone(true);
          setTimeout(() => setShowDone(false), 4000);
        },
      },
    );
  }

  return (
    <div ref={rootRef} className="relative flex items-center justify-end gap-x-3">
      {/* Result text floats under the button on phones, beside it on desktop. */}
      {exportLeads.isError ? (
        <p role="alert" className="absolute top-full right-0 mt-1 w-56 text-right text-xs text-danger-text sm:static sm:w-auto sm:max-w-xs">
          {describeError(exportLeads.error)}
        </p>
      ) : showDone && exportLeads.data ? (
        <p role="status" className="absolute top-full right-0 mt-1 inline-flex items-center gap-1 text-xs whitespace-nowrap text-lime-text sm:static">
          <Check className="size-3.5" aria-hidden />
          Exported {exportLeads.data.count} {exportLeads.data.count === 1 ? "lead" : "leads"}
        </p>
      ) : null}
      <Button
        size="sm"
        variant="primary"
        onClick={() => setOpen((v) => !v)}
        loading={exportLeads.isPending}
        aria-expanded={open}
        aria-haspopup="menu"
        icon={<Download className="size-4" aria-hidden />}
        aria-label={`${label}: ${scope}`}
        className="w-9 px-0 sm:w-auto sm:px-3"
      >
        {/* Phones: icon only, so the page title keeps its row. */}
        <span className="hidden sm:inline">{label}</span>
        <ChevronDown className="hidden size-3.5 sm:block" aria-hidden />
      </Button>
      {open ? (
        <div role="menu" aria-label="Export" className="glass absolute top-full right-0 z-30 mt-2 w-64 space-y-1 rounded-2xl p-1.5">
          <p className="px-3 pt-1.5 pb-1 text-xs text-ink-muted">Exports {scope}</p>
          {[
            { messages: false, title: "Leads only", detail: "Name, phone, status, owner, follow-up, courses" },
            { messages: true, title: "Leads and messages", detail: "Adds every message, for records" },
          ].map((option) => (
            <button
              key={option.title}
              type="button"
              role="menuitem"
              onClick={() => run(option.messages)}
              className="flex w-full flex-col items-start rounded-xl px-3 py-2 text-left hover:bg-surface-3"
            >
              <span className="text-sm font-medium">{option.title}</span>
              <span className="text-xs text-ink-muted">{option.detail}</span>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
