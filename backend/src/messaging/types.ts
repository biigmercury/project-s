// Provider-neutral messaging contract (PRD FR-05).
// Nothing outside src/messaging/<provider>/ may import provider-specific types.

export type ConnectionState = "DISCONNECTED" | "CONNECTING" | "WAITING_QR" | "CONNECTED";

export interface ConnectionStatus {
  state: ConnectionState;
  phone: string | null;
  error?: string;
}

export interface InboundMessage {
  providerMessageId: string;
  /**
   * true when the business sent this from the WhatsApp app itself (not through this system),
   * e.g. staff replying on the phone. The phone/profile fields then describe the customer chat.
   */
  fromMe: boolean;
  /** Provider chat id used to reply (WhatsApp jid). */
  chatId: string;
  /** Sender's phone number in E.164 form when the provider exposes it. */
  phone: string | null;
  profileName: string | null;
  /** Click-to-chat ad or link context, when WhatsApp provides it (e.g. "Facebook ad: Summer promo"). */
  referral: string | null;
  /** "text" for plain text; "unsupported" for media, stickers, etc. (MVP is text-only). */
  messageType: "text" | "unsupported";
  text: string;
  receivedAt: Date;
}

/** A chat WhatsApp shares when a phone is linked (history sync). */
export interface HistoryChat {
  chatId: string;
  phone: string | null;
  name: string | null;
  messages: { id: string | null; fromMe: boolean; text: string; at: Date }[];
}

export interface SendResult {
  providerMessageId: string | null;
}

export interface MessagingConnection {
  connect(): Promise<void>;
  /** Unlink the device and forget the saved session. */
  disconnect(): Promise<void>;
  /** Drop and re-open the socket, keeping the saved session. */
  reconnect(): Promise<void>;
  /**
   * Link by phone number instead of a QR code: the person types the code that arrives
   * through `onPairingCode` into WhatsApp > Linked devices > Link with phone number.
   * `phone` is digits only, with the country code (no +).
   */
  pair(phone: string): Promise<void>;
  send(chatId: string, text: string): Promise<SendResult>;
  /** Best-effort typing indicator. */
  setTyping(chatId: string, typing: boolean): Promise<void>;
  status(): ConnectionStatus;
}

export interface ConnectionHandlers {
  onQr(qrDataUrl: string): void;
  /** The 8-character code to type into WhatsApp when linking by phone number. */
  onPairingCode?(code: string): void;
  onStatus(status: ConnectionStatus): void;
  onMessage(message: InboundMessage): void;
  /** A piece of chat history. `done` is true on the last piece. */
  onHistory?(chats: HistoryChat[], done: boolean): void;
}

export interface ConnectionOptions {
  /** Ask WhatsApp for as much chat history as it will give, when the phone links. */
  syncFullHistory?: boolean;
}
