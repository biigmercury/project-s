// Scheduled follow-ups stop on their own when the situation changes.
import { prisma } from "../db/prisma.js";
import type { CancelReason } from "../generated/prisma/enums.js";
import { publish } from "../realtime/events.js";

/** Cancel every follow-up still waiting for a lead. Returns how many were cancelled. */
export async function cancelScheduledForLead(businessId: string, leadId: string, reason: CancelReason): Promise<number> {
  const { count } = await prisma.scheduledMessage.updateMany({
    where: { businessId, leadId, state: "SCHEDULED" },
    data: { state: "CANCELLED", cancelReason: reason },
  });
  if (count > 0) publish(businessId, { type: "scheduled.updated" });
  return count;
}

/** The cancel reason for a lead status change, if that status ends follow-ups. */
export function cancelReasonForStatus(status: string): CancelReason | null {
  if (status === "CONVERTED") return "CONVERTED";
  if (status === "LOST") return "LOST";
  if (status === "OPTED_OUT") return "OPTED_OUT";
  return null;
}
