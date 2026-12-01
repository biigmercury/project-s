"use client";

import { useState } from "react";
import { Check, Download } from "lucide-react";
import type { LeadListQuery } from "@/lib/api/contract";
import { describeError } from "@/lib/api/errors";
import { useWorkspace } from "@/lib/session/session-context";
import { useExportLeads } from "@/features/leads/use-export-leads";
import { Button } from "@/components/ui/button";

/** "Export CSV" for the leads matching the current dashboard filters. */
export function ExportLeadsButton({
  query,
  filtered,
}: {
  query: Omit<LeadListQuery, "cursor" | "limit">;
  filtered: boolean;
}) {
  const { can } = useWorkspace();
  const exportLeads = useExportLeads();
  const [showDone, setShowDone] = useState(false);

  if (!can("lead:export")) return null;
  const label = exportLeads.isPending ? "Exporting…" : filtered ? "Export filtered" : "Export CSV";

  return (
    <div className="relative flex items-center justify-end gap-x-3">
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
        onClick={() =>
          exportLeads.mutate(query, {
            onSuccess: () => {
              setShowDone(true);
              setTimeout(() => setShowDone(false), 4000);
            },
          })
        }
        loading={exportLeads.isPending}
        icon={<Download className="size-4" aria-hidden />}
        title={filtered ? "Exports every lead matching your filters" : "Exports all leads in this workspace"}
        aria-label={label}
        className="w-9 px-0 sm:w-auto sm:px-3"
      >
        {/* Phones: icon only, so the page title keeps its row. */}
        <span className="hidden sm:inline">{label}</span>
      </Button>
    </div>
  );
}
