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

export interface SendResult {
  providerMessageId: string | null;
}

export interface MessagingConnection {
  connect(): Promise<void>;
  /** Unlink the device and forget the saved session. */
  disconnect(): Promise<void>;
  /** Drop and re-open the socket, keeping the saved session. */
  reconnect(): Promise<void>;
  send(chatId: string, text: string): Promise<SendResult>;
  /** Best-effort typing indicator. */
  setTyping(chatId: string, typing: boolean): Promise<void>;
  status(): ConnectionStatus;
}

export interface ConnectionHandlers {
  onQr(qrDataUrl: string): void;
  onStatus(status: ConnectionStatus): void;
  onMessage(message: InboundMessage): void;
}
