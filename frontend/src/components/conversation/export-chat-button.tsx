"use client";

import { useEffect, useState } from "react";
import { Check, Download } from "lucide-react";
import { describeError } from "@/lib/api/errors";
import type { Lead } from "@/lib/api/types";
import { displayLeadName } from "@/lib/format";
import { useWorkspace } from "@/lib/session/session-context";
import { useExportChat } from "@/features/leads/use-export-leads";
import { Button } from "@/components/ui/button";

/** Downloads this customer's whole chat as one CSV table (FR-14). */
export function ExportChatButton({ lead }: { lead: Lead }) {
  const { can } = useWorkspace();
  const exportChat = useExportChat();
  const [showDone, setShowDone] = useState(false);

  useEffect(() => {
    if (!showDone) return;
    const timer = setTimeout(() => setShowDone(false), 4000);
    return () => clearTimeout(timer);
  }, [showDone]);

  if (!can("lead:export")) return null;
  const label = exportChat.isPending ? "Exporting…" : "Export chat";

  return (
    <div className="relative flex items-center gap-x-2">
      {exportChat.isError ? (
        <p role="alert" className="absolute top-full right-0 z-10 mt-1 w-56 text-right text-xs text-danger-text">
          {describeError(exportChat.error)}
        </p>
      ) : showDone && exportChat.data ? (
        <p role="status" className="absolute top-full right-0 z-10 mt-1 inline-flex items-center gap-1 text-xs whitespace-nowrap text-lime-text">
          <Check className="size-3.5" aria-hidden />
          Exported {exportChat.data.messages} {exportChat.data.messages === 1 ? "message" : "messages"}
        </p>
      ) : null}
      <Button
        size="sm"
        variant="secondary"
        loading={exportChat.isPending}
        icon={<Download className="size-4" aria-hidden />}
        aria-label={`${label}: download this conversation as a CSV file`}
        title="Download this conversation as a CSV file"
        className="w-9 px-0 xl:w-auto xl:px-3"
        onClick={() =>
          exportChat.mutate(
            { leadId: lead.id, customer: displayLeadName(lead), phone: lead.phone },
            { onSuccess: () => setShowDone(true) },
          )
        }
      >
        {/* Below xl: icon only, so the customer name keeps its room. */}
        <span className="hidden xl:inline">{label}</span>
      </Button>
    </div>
  );
}
