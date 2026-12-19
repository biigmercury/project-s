// Baileys transport for one business. Owns exactly one socket at a time, with a
// reconnect guard and capped backoff so a flapping connection can't stack sockets.
import makeWASocket, {
  Browsers,
  DisconnectReason,
  fetchLatestBaileysVersion,
  generateMessageIDV2,
  jidNormalizedUser,
  type WASocket,
} from "@whiskeysockets/baileys";
import pino from "pino";
import QRCode from "qrcode";
import { parseHistory, parseIncoming, shouldProcess } from "./parse.js";
import type {
  ConnectionHandlers,
  ConnectionOptions,
  ConnectionStatus,
  MessagingConnection,
  SendResult,
} from "../types.js";
import { clearAuthState, useDatabaseAuthState } from "./authState.js";

// Baileys logs benign protocol noise at warn/error; keep it quiet.
const baileysLogger = pino({ level: "silent" });

export function createBaileysConnection(connectionId: string, handlers: ConnectionHandlers, options: ConnectionOptions = {}): MessagingConnection {
  let sock: WASocket | null = null;
  let connecting = false;
  let manualClose = false;
  let backoffMs = 1000;
  let current: ConnectionStatus = { state: "DISCONNECTED", phone: null };
  // Set while the person is linking by phone number instead of scanning the QR.
  let pairingPhone: string | null = null;
  // Ids of messages this system sent, so their echoes aren't recorded as "sent from the phone".
  const ownSends = new Map<string, number>();
  const OWN_SEND_TTL_MS = 10 * 60_000;

  const setStatus = (next: Partial<ConnectionStatus> & Pick<ConnectionStatus, "state">) => {
    current = { phone: current.phone, ...next };
    handlers.onStatus(current);
  };

  // The one pending retry, so a disconnect or reconnect can cancel it. A stray timer would
  // otherwise open a second socket for the same number and the two would keep kicking each other off.
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  const clearRetry = () => {
    if (retryTimer) clearTimeout(retryTimer);
    retryTimer = null;
  };
  const scheduleConnect = (ms: number) => {
    clearRetry();
    retryTimer = setTimeout(() => {
      retryTimer = null;
      connect().catch(() => {});
    }, ms);
  };

  async function connect(): Promise<void> {
    if (connecting || current.state === "CONNECTED") return;
    clearRetry();
    connecting = true;
    manualClose = false;
    setStatus({ state: "CONNECTING" });

    let auth: Awaited<ReturnType<typeof useDatabaseAuthState>>;
    let version: Awaited<ReturnType<typeof fetchLatestBaileysVersion>>["version"];
    try {
      auth = await useDatabaseAuthState(connectionId);
      version = (await fetchLatestBaileysVersion()).version;
    } catch (err) {
      // Don't stay on "Connecting…" forever: report it and try again shortly.
      connecting = false;
      setStatus({ state: "DISCONNECTED", error: err instanceof Error ? err.message : "Couldn't start the WhatsApp connection" });
      const wait = Math.min(backoffMs, 30_000);
      backoffMs = wait * 2;
      scheduleConnect(wait);
      return;
    }
    const { state, saveCreds } = auth;
    const socket = makeWASocket({
      version,
      auth: state,
      logger: baileysLogger,
      markOnlineOnConnect: false,
      // WhatsApp sends more history to a desktop-style link, and only when this is on.
      // Not macOS("Desktop"): WhatsApp now closes that connection at once ("Connection Terminated").
      ...(options.syncFullHistory ? { syncFullHistory: true, browser: Browsers.windows("Desktop") } : {}),
    });
    sock = socket;
    let pairingRequested = false;

    socket.ev.on("creds.update", saveCreds);

    socket.ev.on("connection.update", async ({ connection, lastDisconnect, qr }) => {
      if (qr) {
        setStatus({ state: "WAITING_QR" });
        // A QR means this socket is ready to be linked. Ask for the number code once per socket.
        if (pairingPhone && !pairingRequested && !socket.authState.creds.registered) {
          pairingRequested = true;
          try {
            handlers.onPairingCode?.(await socket.requestPairingCode(pairingPhone));
          } catch {
            pairingRequested = false;
            setStatus({ state: "WAITING_QR", error: "Couldn't get a link code. Check the number and try again." });
          }
        }
        try {
          handlers.onQr(await QRCode.toDataURL(qr, { margin: 1, width: 320 }));
        } catch {
          /* ignore QR render errors */
        }
      }

      if (connection === "open") {
        connecting = false;
        backoffMs = 1000;
        pairingPhone = null;
        const me = socket.user?.id?.split(":")[0]?.split("@")[0];
        setStatus({ state: "CONNECTED", phone: me ? `+${me}` : null, error: undefined });
      }

      if (connection === "close") {
        connecting = false;
        if (sock !== socket) return; // a newer socket replaced this one
        const code = (lastDisconnect?.error as { output?: { statusCode?: number } } | undefined)?.output?.statusCode;
        if (code === DisconnectReason.connectionReplaced) {
          // Another process opened this session (e.g. the new instance during a
          // deploy). Step aside without touching the shared status or keys;
          // reconnecting would kick it off again and both would fight.
          sock = null;
          return;
        }
        setStatus({ state: "DISCONNECTED", error: lastDisconnect?.error?.message });

        if (manualClose) {
          sock = null;
          return;
        }
        if (code === DisconnectReason.loggedOut) {
          // A revoked linked-device session can't recover: forget it and offer a fresh QR.
          sock = null;
          await clearAuthState(connectionId).catch(() => {});
          setStatus({ state: "DISCONNECTED", phone: null, error: "Logged out from the phone" });
          scheduleConnect(1000);
          return;
        }
        const wait = Math.min(backoffMs, 30_000);
        backoffMs = wait * 2;
        scheduleConnect(wait);
      }
    });

    socket.ev.on("messaging-history.set", ({ chats, contacts, messages, isLatest, progress }) => {
      if (!handlers.onHistory) return;
      const names = new Map<string, string>();
      for (const ct of contacts ?? []) if (ct.id && (ct.name || ct.notify)) names.set(ct.id, (ct.name ?? ct.notify) as string);
      for (const ch of chats ?? []) if (ch.id && ch.name && !names.has(ch.id)) names.set(ch.id, ch.name);
      handlers.onHistory(parseHistory(messages ?? [], names), isLatest === true || progress === 100);
    });

    socket.ev.on("messages.upsert", ({ messages, type }) => {
      const ownJid = socket.user?.id ? jidNormalizedUser(socket.user.id) : null;
      const now = Date.now();
      for (const [id, at] of ownSends) if (now - at > OWN_SEND_TTL_MS) ownSends.delete(id);

      for (const msg of messages) {
        const parsed = parseIncoming(msg);
        if (!parsed) continue;
        if (!shouldProcess(parsed, { type, now, ownJid, sentByUs: ownSends.has(parsed.providerMessageId) })) continue;
        handlers.onMessage(parsed);
      }
    });
  }

  async function disconnect(): Promise<void> {
    manualClose = true;
    clearRetry();
    try {
      await sock?.logout();
    } catch {
      /* ignore */
    }
    try {
      sock?.end(undefined);
    } catch {
      /* ignore */
    }
    sock = null;
    connecting = false;
    pairingPhone = null;
    await clearAuthState(connectionId);
    setStatus({ state: "DISCONNECTED", phone: null, error: undefined });
  }

  /** Restart the socket so its next QR moment also asks WhatsApp for a code for this number. */
  async function pair(phone: string): Promise<void> {
    if (current.state === "CONNECTED") throw new Error("This number is already linked");
    pairingPhone = phone.replace(/\D/g, "");
    await reconnect();
  }

  async function reconnect(): Promise<void> {
    manualClose = true;
    clearRetry();
    try {
      sock?.end(new Error("manual reconnect"));
    } catch {
      /* ignore */
    }
    sock = null;
    connecting = false;
    setStatus({ state: "DISCONNECTED" });
    await connect();
  }

  async function send(chatId: string, text: string): Promise<SendResult> {
    if (!sock || current.state !== "CONNECTED") throw new Error("WhatsApp is not connected");
    const messageId = generateMessageIDV2(sock.user?.id);
    ownSends.set(messageId, Date.now());
    const sent = await sock.sendMessage(chatId, { text }, { messageId });
    return { providerMessageId: sent?.key?.id ?? messageId };
  }

  async function setTyping(chatId: string, typing: boolean): Promise<void> {
    try {
      await sock?.sendPresenceUpdate(typing ? "composing" : "paused", chatId);
    } catch {
      /* best-effort */
    }
  }

  return { connect, disconnect, reconnect, pair, send, setTyping, status: () => current };
}
