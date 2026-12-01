"use client";

import { useMutation } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { ExportQuery } from "@/lib/api/contract";
import { useWorkspace } from "@/lib/session/session-context";

/** "leads-skillboost-2026-12-01.csv" */
export function exportFileName(businessName: string, now: Date): string {
  const slug = businessName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  const pad = (n: number) => String(n).padStart(2, "0");
  return `leads-${slug || "workspace"}-${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}.csv`;
}

/**
 * CSV export (FR-14), built by the server (GET /leads/export.csv): all leads,
 * one status, or chosen ids; optionally with messages. 20 exports per hour.
 */
export function useExportLeads() {
  const { businessId, businessName } = useWorkspace();
  return useMutation({
    mutationFn: async (query: ExportQuery) => {
      const csv = await api.exportLeadsCsv(businessId, query);
      downloadText(csv, exportFileName(businessName, new Date()), "text/csv;charset=utf-8");
      // Header row, then one row per lead until the blank line before messages.
      const leadRows = csv.split(/\r\n\r\n|\r\n,*\r\n/)[0]!.split("\r\n").length - 1;
      return { count: Math.max(0, leadRows) };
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
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
