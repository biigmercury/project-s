// Sending: per-business serialization (one message at a time, with a minimum gap),
// retries with backoff for transient failures, and a short typing indicator.
import type { MessagingConnection } from "../messaging/types.js";
import { prisma } from "../db/prisma.js";
import { errorCategory, errorMessage, logger } from "../lib/logger.js";
import { publish } from "../realtime/events.js";

// Overridable for tests; production uses the defaults.
const MIN_GAP_MS = Number(process.env.SEND_MIN_GAP_MS ?? 1200);
const RETRY_BASE_MS = Number(process.env.SEND_RETRY_BASE_MS ?? 1000);
const RETRY_DELAYS_MS = [RETRY_BASE_MS, RETRY_BASE_MS * 2, RETRY_BASE_MS * 4]; // 3 retries after the first attempt
const TYPING_ENABLED = process.env.SEND_TYPING_DELAY !== "off";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Typing pause scaled to message length: 0.8s to 2.5s. */
export function typingDelayMs(text: string): number {
  return Math.min(2500, 800 + text.length * 4);
}

export async function withRetry<T>(fn: () => Promise<T>, delays = RETRY_DELAYS_MS): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= delays.length; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      if (attempt < delays.length) await sleep(delays[attempt]);
    }
  }
  throw lastErr;
}

const chains = new Map<string, Promise<unknown>>();
const lastSentAt = new Map<string, number>();

/** Run fn after any earlier send for the same business, keeping a minimum gap between sends. */
export function serialize<T>(businessId: string, fn: () => Promise<T>): Promise<T> {
  const prev = chains.get(businessId) ?? Promise.resolve();
  const next = prev
    .catch(() => {})
    .then(async () => {
      const wait = (lastSentAt.get(businessId) ?? 0) + MIN_GAP_MS - Date.now();
      if (wait > 0) await sleep(wait);
      try {
        return await fn();
      } finally {
        lastSentAt.set(businessId, Date.now());
      }
    });
  chains.set(businessId, next);
  return next;
}

/**
 * Send a message that already exists in the database as PENDING, and record the outcome.
 * Returns true when it was sent.
 */
export async function deliverStoredMessage(
  conn: MessagingConnection | undefined,
  businessId: string,
  messageId: string,
  opts: { typing: boolean },
): Promise<boolean> {
  const message = await prisma.message.findFirst({
    where: { id: messageId, businessId },
    include: { conversation: { include: { lead: true } } },
  });
  if (!message || message.sendState !== "PENDING") return message?.sendState === "SENT";

  const chatId = message.conversation.lead.whatsappId;
  try {
    if (!conn) throw new Error("WhatsApp is not connected");
    const result = await serialize(businessId, async () => {
      if (opts.typing && TYPING_ENABLED) {
        await conn.setTyping(chatId, true);
        await sleep(typingDelayMs(message.text));
        await conn.setTyping(chatId, false);
      }
      return withRetry(() => conn.send(chatId, message.text));
    });
    await prisma.message.update({
      where: { id: message.id },
      data: { sendState: "SENT", providerMessageId: result.providerMessageId, error: null },
    });
    publish(businessId, { type: "message.updated", conversationId: message.conversationId, messageId: message.id });
    return true;
  } catch (err) {
    await prisma.message.update({
      where: { id: message.id },
      data: { sendState: "FAILED", error: errorMessage(err).slice(0, 500) },
    });
    logger.warn({ businessId, messageId: message.id, category: errorCategory(err), error: errorMessage(err) }, "send failed");
    publish(businessId, { type: "message.updated", conversationId: message.conversationId, messageId: message.id });
    return false;
  }
}
