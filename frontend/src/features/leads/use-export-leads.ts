"use client";

import { useMutation } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { ExportQuery } from "@/lib/api/contract";
import { useWorkspace } from "@/lib/session/session-context";

/** UTF-8 byte-order mark: tells Excel the file is UTF-8. */
const BOM = String.fromCharCode(0xfeff);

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
      const raw = await api.exportLeadsCsv(businessId, query);
      // Reading a response as text drops the server's UTF-8 BOM; put it back so
      // Excel shows ₦ and accented names correctly.
      const csv = raw.startsWith(BOM) ? raw : BOM + raw;
      downloadText(csv, exportFileName(businessName, new Date()), "text/csv;charset=utf-8");
      // Header row, then one row per lead until the blank line before messages.
      const leadRows = csv.split(/\r\n\r\n|\r\n,*\r\n/)[0]!.split("\r\n").length - 1;
      return { count: Math.max(0, leadRows) };
    },
  });
}

/** "chat-ada-obi-2348031234567-2026-12-02.csv" (matches the backend's file name). */
export function chatFileName(customer: string, phone: string | null, now: Date): string {
  const slug = customer
    .normalize("NFD")
    .replace(/\p{M}/gu, "") // Ọ̀ṣun → Osun
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  const digits = (phone ?? "").replace(/\D/g, "");
  const pad = (n: number) => String(n).padStart(2, "0");
  const date = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  return `${["chat", slug || "customer", digits, date].filter(Boolean).join("-")}.csv`;
}

/** One chat (FR-14), built by the server (GET /leads/:id/export.csv). Counts toward the export limit. */
export function useExportChat() {
  const { businessId } = useWorkspace();
  return useMutation({
    mutationFn: async ({ leadId, customer, phone }: { leadId: string; customer: string; phone: string | null }) => {
      const raw = await api.exportChatCsv(businessId, leadId);
      const csv = raw.startsWith(BOM) ? raw : BOM + raw;
      downloadText(csv, chatFileName(customer, phone, new Date()), "text/csv;charset=utf-8");
      return { messages: Math.max(0, csv.split("\r\n").length - 1) };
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
