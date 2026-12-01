"use client";

import { useMutation } from "@tanstack/react-query";
import type { LeadListQuery } from "@/lib/api/contract";
import { ApiError } from "@/lib/api/errors";
import { useWorkspace } from "@/lib/session/session-context";
import { fetchAllLeads } from "./fetch-all-leads";
import { exportFileName, leadsToCsv } from "./leads-csv";

/** Built in the browser from the list API; past this, ask for narrower filters. */
export const MAX_EXPORT_ROWS = 5000;

/**
 * Exports every lead matching the dashboard filters (not just the loaded
 * pages) as CSV. ASSUMPTION E1: built client-side from GET /leads; see
 * docs/api-contract.md for the server-side alternative.
 */
export function useExportLeads() {
  const { businessId, businessName } = useWorkspace();

  return useMutation({
    mutationFn: async (query: Omit<LeadListQuery, "cursor" | "limit">) => {
      const { items, tooMany } = await fetchAllLeads(businessId, query, MAX_EXPORT_ROWS);
      if (tooMany) {
        throw new ApiError(
          422,
          "VALIDATION_FAILED",
          `That's more than ${MAX_EXPORT_ROWS.toLocaleString()} leads. Narrow the filters (for example a date range) and export again.`,
        );
      }

      downloadText(leadsToCsv(items), exportFileName(businessName, new Date()), "text/csv;charset=utf-8");
      return { count: items.length };
    },
  });
}

function downloadText(contents: string, fileName: string, type: string) {
  const url = URL.createObjectURL(new Blob([contents], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  // Give the browser a moment to start the download before freeing the blob.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
