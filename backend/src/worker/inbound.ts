// Store a message from WhatsApp durably (exactly once), then schedule matching.
// Customer messages are matched; messages staff typed on the business phone are
// recorded as staff replies and pause auto-reply for that chat.
import { Prisma } from "../generated/prisma/client.js";
import { prisma } from "../db/prisma.js";
import { logger } from "../lib/logger.js";
import { detectSource, type SourceRule } from "../matching/hours.js";
import type { InboundMessage } from "../messaging/types.js";
import { processQueue } from "../queue/index.js";
import { publish } from "../realtime/events.js";
import { cancelScheduledForLead } from "../scheduling/cancel.js";

export async function handleInbound(businessId: string, msg: InboundMessage): Promise<void> {
  const now = new Date();
  const settings = await prisma.businessSettings.findUnique({ where: { businessId } });

  let lead = await prisma.lead.findUnique({
    where: { businessId_whatsappId: { businessId, whatsappId: msg.chatId } },
    include: { conversation: true },
  });

  if (!lead) {
    const source = msg.fromMe
      ? "Started by business"
      : (detectSource(msg.text, msg.referral, (settings?.sourceRules as SourceRule[] | null) ?? []) ?? "WhatsApp");
    try {
      lead = await prisma.lead.create({
        data: {
          businessId,
          whatsappId: msg.chatId,
          phone: msg.phone,
          profileName: msg.profileName,
          source,
          // Someone who writes to the business first has opted in; one the business wrote to first has not.
          optIn: msg.fromMe ? "UNKNOWN" : "OPTED_IN",
          optInSource: msg.fromMe ? null : "Messaged first",
          optInAt: msg.fromMe ? null : now,
          firstContactAt: msg.receivedAt,
          lastMessageAt: now,
          conversation: { create: { businessId } },
        },
        include: { conversation: true },
      });
    } catch (err) {
      // Two first messages raced; the other one created the lead.
      if (!(err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002")) throw err;
      lead = await prisma.lead.findUniqueOrThrow({
        where: { businessId_whatsappId: { businessId, whatsappId: msg.chatId } },
        include: { conversation: true },
      });
    }
  } else {
    await prisma.lead.update({
      where: { id: lead.id },
      data: {
        lastMessageAt: now,
        // An imported or business-started contact who now writes in has opted in.
        ...(!msg.fromMe && lead.optIn === "UNKNOWN" ? { optIn: "OPTED_IN" as const, optInSource: "Messaged first", optInAt: now } : {}),
        ...(msg.phone && !lead.phone ? { phone: msg.phone } : {}),
        ...(msg.profileName ? { profileName: msg.profileName } : {}),
      },
    });
  }

  const conversation =
    lead.conversation ?? (await prisma.conversation.create({ data: { businessId, leadId: lead.id } }));

  let messageId: string;
  try {
    const message = await prisma.message.create({
      data: {
        businessId,
        conversationId: conversation.id,
        direction: msg.fromMe ? "OUTBOUND" : "INBOUND",
        senderType: msg.fromMe ? "USER" : "CUSTOMER", // sentById stays null: sent from the WhatsApp app
        text: msg.text,
        messageType: msg.messageType,
        providerMessageId: msg.providerMessageId,
        sendState: msg.fromMe ? "SENT" : "RECEIVED",
        createdAt: msg.receivedAt,
      },
    });
    messageId = message.id;
  } catch (err) {
    // Same provider event delivered twice: already stored, nothing more to do.
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      logger.info({ businessId, eventId: msg.providerMessageId }, "duplicate provider event ignored");
      return;
    }
    throw err;
  }
  logger.info(
    { businessId, conversationId: conversation.id, eventId: msg.providerMessageId, fromMe: msg.fromMe, messageType: msg.messageType },
    "message stored",
  );
  publish(businessId, { type: "message.created", conversationId: conversation.id, messageId });

  if (msg.fromMe) {
    // Staff replied on the phone: stop auto-replies so the bot doesn't talk over them.
    const takeOver = conversation.mode === "AUTO";
    await prisma.conversation.update({
      where: { id: conversation.id },
      data: {
        lastMessageAt: now,
        ...(takeOver ? { mode: "HUMAN", takenOverById: null, handoffReason: null, modeChangedAt: now } : {}),
      },
    });
    if (takeOver) {
      await prisma.conversationEvent.create({
        data: { conversationId: conversation.id, type: "TAKEN_OVER", detail: "Replied from the WhatsApp app" },
      });
    }
    if (lead.status === "NEW") {
      await prisma.lead.update({
        where: { id: lead.id },
        data: { status: "ENGAGED", statusSetAt: now, statusSetById: null, statusSetByAutomation: true },
      });
    }
    // A person is talking to them now, so a scheduled follow-up would talk over them.
    await cancelScheduledForLead(businessId, lead.id, "REPLIED");
    publish(businessId, { type: "conversation.updated", conversationId: conversation.id });
    return;
  }

  // Anything the customer says ends their scheduled follow-ups, and counts as a reply to a broadcast.
  await cancelScheduledForLead(businessId, lead.id, "REPLIED");
  await prisma.broadcastRecipient.updateMany({
    where: { leadId: lead.id, state: "SENT", replied: false, sentAt: { gte: new Date(now.getTime() - 7 * 86_400_000) } },
    data: { replied: true },
  });

  // A closed conversation reopens when the customer writes again.
  await prisma.conversation.update({
    where: { id: conversation.id },
    data: { lastInboundAt: msg.receivedAt, lastMessageAt: now, ...(conversation.closedAt ? { closedAt: null } : {}) },
  });
  if (conversation.closedAt) {
    await prisma.conversationEvent.create({
      data: { conversationId: conversation.id, type: "REOPENED", detail: "Customer sent a new message" },
    });
  }
  publish(businessId, { type: "conversation.updated", conversationId: conversation.id });

  const delayMs = (settings?.groupingDelaySeconds ?? 5) * 1000;
  await processQueue().add(
    "process",
    { businessId, conversationId: conversation.id, messageId },
    { delay: delayMs, jobId: `${conversation.id}-${messageId}`, attempts: 1 },
  );
}
