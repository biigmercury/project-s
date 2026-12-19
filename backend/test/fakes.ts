// Shared fakes for integration tests: queues record jobs, realtime records events,
// and a fake WhatsApp connection records sends.
import type { MessagingConnection } from "../src/messaging/types.js";

export const jobs: { queue: string; name: string; data: any; opts: any }[] = [];
export const events: { businessId: string; event: any }[] = [];
export const redisStore = new Map<string, string>();
export const mails: { to: string; subject: string; text: string }[] = [];

export function resetFakes() {
  jobs.length = 0;
  events.length = 0;
  redisStore.clear();
  mails.length = 0;
}

export function fakeConnection(opts: { fail?: boolean } = {}) {
  const sent: { chatId: string; text: string }[] = [];
  let n = 0;
  const conn: MessagingConnection = {
    connect: async () => {},
    disconnect: async () => {},
    reconnect: async () => {},
    pair: async () => {},
    setTyping: async () => {},
    status: () => ({ state: "CONNECTED", phone: "+2340000000000" }),
    send: async (chatId, text) => {
      if (opts.fail) throw new Error("socket closed");
      sent.push({ chatId, text });
      return { providerMessageId: `out-${++n}` };
    },
  };
  return { conn, sent };
}
