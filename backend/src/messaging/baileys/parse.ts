import type { WAMessage } from "@whiskeysockets/baileys";
import type { HistoryChat, InboundMessage } from "../types.js";

/**
 * Turn a raw Baileys message into a provider-neutral one. Direct chats only.
 * Messages the business sent from its own phone are kept (fromMe: true) so the dashboard
 * shows replies staff typed in the WhatsApp app.
 */
export function parseIncoming(msg: WAMessage): InboundMessage | null {
  const key = msg.key;
  if (!msg.message || !key.id) return null;
  const chatId = key.remoteJid;
  if (!chatId) return null;
  // MVP: direct chats only. Skip groups, status, broadcasts and newsletters.
  if (
    chatId.endsWith("@g.us") ||
    chatId.endsWith("@broadcast") ||
    chatId.endsWith("@newsletter") ||
    chatId === "status@broadcast"
  ) {
    return null;
  }

  const m = msg.message;
  const text = m.conversation || m.extendedTextMessage?.text || null;
  // Protocol/system messages (reactions, edits, receipts) carry no customer content.
  if (!text && (m.protocolMessage || m.reactionMessage || m.senderKeyDistributionMessage)) return null;

  const tsSeconds = Number(msg.messageTimestamp ?? 0);
  const fromMe = !!key.fromMe;
  return {
    providerMessageId: key.id,
    fromMe,
    chatId,
    phone: senderPhone(chatId, key.remoteJidAlt),
    // pushName on our own messages is the business's name, not the customer's.
    profileName: fromMe ? null : (msg.pushName ?? null),
    referral: fromMe ? null : referralOf(m),
    messageType: text ? "text" : "unsupported",
    text: text ?? `[${unsupportedLabel(m)}]`,
    receivedAt: tsSeconds ? new Date(tsSeconds * 1000) : new Date(),
  };
}

/**
 * Best-effort E.164 number. WhatsApp increasingly uses privacy ids (@lid) whose digits
 * are NOT the phone number; when that happens the real number is on remoteJidAlt.
 */
export function senderPhone(chatId: string, alt?: string | null): string | null {
  let pnJid = chatId;
  if (chatId.endsWith("@lid")) {
    if (!alt || !alt.endsWith("@s.whatsapp.net")) return null;
    pnJid = alt;
  }
  const digits = pnJid.split("@")[0].split(":")[0].replace(/\D/g, "");
  return digits ? `+${digits}` : null;
}

/** Ad / click-to-chat context WhatsApp attaches to the first message. */
function referralOf(m: NonNullable<WAMessage["message"]>): string | null {
  const ctx = m.extendedTextMessage?.contextInfo ?? m.imageMessage?.contextInfo ?? null;
  const ad = ctx?.externalAdReply;
  if (!ad) return null;
  const url = ad.sourceUrl ?? "";
  const platform = /instagram/i.test(url) ? "Instagram" : /facebook|fb\.me/i.test(url) ? "Facebook" : null;
  const label = platform ? `${platform} ad` : "Ad";
  return ad.title ? `${label}: ${ad.title}`.slice(0, 120) : label;
}

function unsupportedLabel(m: NonNullable<WAMessage["message"]>): string {
  if (m.imageMessage) return "image";
  if (m.audioMessage) return "voice note";
  if (m.videoMessage) return "video";
  if (m.documentMessage) return "document";
  if (m.stickerMessage) return "sticker";
  if (m.locationMessage) return "location";
  if (m.contactMessage) return "contact";
  return "unsupported message";
}

const PHONE_MESSAGE_MAX_AGE_MS = 5 * 60_000;
const OFFLINE_MESSAGE_MAX_AGE_MS = 24 * 60 * 60_000;

/**
 * Whether an upserted message should be handed to the app.
 *
 * Baileys tags live messages "notify". Messages delivered while this server
 * was offline (asleep, restarting, redeploying) arrive tagged "append", as do
 * echoes of our own sends; customer messages from that backlog must still be
 * answered. Re-deliveries are dropped later by the unique provider id.
 */
export function shouldProcess(
  parsed: InboundMessage,
  ctx: { type: string; now: number; ownJid: string | null; sentByUs: boolean },
): boolean {
  const age = ctx.now - parsed.receivedAt.getTime();
  if (ctx.type === "append") return !parsed.fromMe && age <= OFFLINE_MESSAGE_MAX_AGE_MS;
  if (ctx.type !== "notify") return false;
  if (!parsed.fromMe) return true;
  if (ctx.sentByUs) return false; // sent by this system
  if (ctx.ownJid && parsed.chatId === ctx.ownJid) return false; // "message yourself" chat
  return age <= PHONE_MESSAGE_MAX_AGE_MS; // staff typing on the phone, not an old sync
}

/** Group a history batch into chats. Direct chats only, text only (the sorter reads words). */
export function parseHistory(messages: WAMessage[], names: Map<string, string>): HistoryChat[] {
  const byChat = new Map<string, HistoryChat>();
  for (const msg of messages) {
    const p = parseIncoming(msg);
    if (!p || p.messageType !== "text") continue;
    let chat = byChat.get(p.chatId);
    if (!chat) {
      chat = { chatId: p.chatId, phone: p.phone, name: names.get(p.chatId) ?? null, messages: [] };
      byChat.set(p.chatId, chat);
    }
    chat.messages.push({ id: p.providerMessageId, fromMe: p.fromMe, text: p.text, at: p.receivedAt });
    if (!chat.name && !p.fromMe && p.profileName) chat.name = p.profileName;
  }
  return [...byChat.values()];
}
