import { describe, expect, it } from "vitest";
import type { WAMessage } from "@whiskeysockets/baileys";
import { parseIncoming, senderPhone, shouldProcess } from "./parse.js";

const msg = (over: Partial<WAMessage> & { key?: Partial<WAMessage["key"]> }): WAMessage =>
  ({
    messageTimestamp: 1764590000,
    pushName: "Ada",
    message: { conversation: "data analytics" },
    ...over,
    key: { id: "ABC", fromMe: false, remoteJid: "2348031234567@s.whatsapp.net", ...over.key },
  }) as WAMessage;

describe("parseIncoming", () => {
  it("normalizes a direct text message", () => {
    expect(parseIncoming(msg({}))).toEqual({
      providerMessageId: "ABC",
      fromMe: false,
      referral: null,
      chatId: "2348031234567@s.whatsapp.net",
      phone: "+2348031234567",
      profileName: "Ada",
      messageType: "text",
      text: "data analytics",
      receivedAt: new Date(1764590000 * 1000),
    });
  });

  it("reads extended text messages", () => {
    expect(parseIncoming(msg({ message: { extendedTextMessage: { text: "hello" } } }))?.text).toBe("hello");
  });

  it("keeps messages sent from the business phone, flagged fromMe, without the business's name", () => {
    expect(parseIncoming(msg({ key: { fromMe: true }, pushName: "Skillboost" }))).toMatchObject({ fromMe: true, profileName: null });
  });

  it("reads ad referrals on the first message", () => {
    const p = parseIncoming(
      msg({ message: { extendedTextMessage: { text: "Hi", contextInfo: { externalAdReply: { title: "December cohort", sourceUrl: "https://www.instagram.com/p/x" } } } } }),
    );
    expect(p?.referral).toBe("Instagram ad: December cohort");
  });

  it("ignores groups, status and newsletters", () => {
    expect(parseIncoming(msg({ key: { remoteJid: "123@g.us" } }))).toBeNull();
    expect(parseIncoming(msg({ key: { remoteJid: "status@broadcast" } }))).toBeNull();
    expect(parseIncoming(msg({ key: { remoteJid: "1@newsletter" } }))).toBeNull();
  });

  it("ignores reactions and protocol messages", () => {
    expect(parseIncoming(msg({ message: { reactionMessage: { text: "👍" } } }))).toBeNull();
  });

  it("marks media as unsupported with a placeholder", () => {
    const p = parseIncoming(msg({ message: { imageMessage: {} } }));
    expect(p).toMatchObject({ messageType: "unsupported", text: "[image]" });
  });
});

describe("senderPhone", () => {
  it("uses the jid digits for phone-number jids", () => {
    expect(senderPhone("2348031234567@s.whatsapp.net")).toBe("+2348031234567");
  });
  it("uses the alt jid for privacy ids", () => {
    expect(senderPhone("99887766@lid", "2348031234567@s.whatsapp.net")).toBe("+2348031234567");
  });
  it("returns null when a privacy id has no phone alt", () => {
    expect(senderPhone("99887766@lid")).toBeNull();
  });
});

describe("shouldProcess", () => {
  const now = 1764590000_000;
  const base = { now, ownJid: "2348000000000@s.whatsapp.net", sentByUs: false };
  const customer = (ageMs: number) => ({ ...parseIncoming(msg({}))!, receivedAt: new Date(now - ageMs) });
  const phone = (ageMs: number, chat = "2348031234567@s.whatsapp.net") => ({
    ...customer(ageMs),
    fromMe: true,
    chatId: chat,
  });

  it("handles live customer messages", () => {
    expect(shouldProcess(customer(1000), { ...base, type: "notify" })).toBe(true);
  });

  it("handles customer messages that arrived while the server was offline", () => {
    expect(shouldProcess(customer(3 * 60 * 60_000), { ...base, type: "append" })).toBe(true);
  });

  it("skips old offline backlog and our own messages in it", () => {
    expect(shouldProcess(customer(25 * 60 * 60_000), { ...base, type: "append" })).toBe(false);
    expect(shouldProcess(phone(1000), { ...base, type: "append" })).toBe(false);
  });

  it("records recent staff messages typed on the phone, but not our sends or self-chat", () => {
    expect(shouldProcess(phone(1000), { ...base, type: "notify" })).toBe(true);
    expect(shouldProcess(phone(1000), { ...base, type: "notify", sentByUs: true })).toBe(false);
    expect(shouldProcess(phone(1000, base.ownJid), { ...base, type: "notify" })).toBe(false);
    expect(shouldProcess(phone(10 * 60_000), { ...base, type: "notify" })).toBe(false);
  });
});
