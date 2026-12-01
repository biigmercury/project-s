import { api } from "@/lib/api";
import type { LeadListQuery } from "@/lib/api/contract";
import type { LeadListItem } from "@/lib/api/types";

const PAGE_SIZE = 100;

/**
 * Every lead matching `query`, page by page. Stops with `tooMany` once more
 * than `cap` leads come back, so callers can ask for narrower filters.
 */
export async function fetchAllLeads(
  businessId: string,
  query: Omit<LeadListQuery, "cursor" | "limit">,
  cap: number,
): Promise<{ items: LeadListItem[]; tooMany: boolean }> {
  const items: LeadListItem[] = [];
  let cursor: string | null = null;
  do {
    const page = await api.listLeads(businessId, { ...query, cursor: cursor ?? undefined, limit: PAGE_SIZE });
    items.push(...page.items);
    cursor = page.nextCursor;
    if (items.length > cap) return { items, tooMany: true };
  } while (cursor);
  return { items, tooMany: false };
}
