/**
 * Frontend DTOs for the AI Business Automation Platform.
 *
 * These mirror the Prisma entities in the Master SDLC Blueprint §2.3.
 * Anything marked "ASSUMPTION" is a field or shape the frontend expects but
 * that is not yet confirmed by the Lead Developer — see docs/api-contract.md.
 *
 * Never add provider credentials (e.g. ChannelConnection.encryptedAuthBlob)
 * to these types. They must never reach the browser.
 */

/** ISO-8601 timestamp string, e.g. "2026-11-27T14:05:00.000Z". */
export type ISODateString = string;

// ---------------------------------------------------------------------------
// Enums (string unions match Prisma enum values exactly)
// ---------------------------------------------------------------------------

export type Role = "OWNER" | "STAFF";

export type LeadStatus =
  | "NEW"
  | "ENGAGED"
  | "FOLLOW_UP"
  | "CONVERTED"
  | "LOST"
  | "OPTED_OUT";

export type MessageDirection = "INBOUND" | "OUTBOUND";

/**
 * ASSUMPTION: delivery states. The SDLC names `sent` and `failed` explicitly;
 * `QUEUED` covers the window between enqueue and provider acknowledgement and
 * `RECEIVED` is used for inbound messages.
 */
export type DeliveryState = "RECEIVED" | "QUEUED" | "SENT" | "FAILED";

/** ASSUMPTION: who authored a message, so the UI can tell AI from human replies. */
export type MessageAuthor = "CUSTOMER" | "AI" | "HUMAN";

export type ConnectionStatus = "CONNECTED" | "DISCONNECTED" | "PAIRING" | "ERROR";

/** ASSUMPTION: why automation was paused. `MANUAL` = a person took over. */
export type HandoffReason =
  | "AI_UNCERTAIN"
  | "SENSITIVE_TOPIC"
  | "PAYMENT"
  | "HANDOFF_RULE"
  | "SPEND_CAP"
  | "MANUAL";

/** ASSUMPTION: Handoff / AuditEvent `actionType` values for conversations. */
export type HandoffAction = "AI_HANDOFF" | "TAKEOVER" | "RESUME";

// ---------------------------------------------------------------------------
// Identity & tenancy
// ---------------------------------------------------------------------------

/** Minimal user reference embedded in other records (actor, assignee…). */
export interface UserSummary {
  id: string;
  name: string;
}

export interface CurrentUser extends UserSummary {
  email: string;
}

export interface Membership {
  businessId: string;
  businessName: string;
  role: Role;
}

/** ASSUMPTION: GET /api/me response. */
export interface SessionDTO {
  user: CurrentUser;
  memberships: Membership[];
}

export interface WorkspaceMember extends UserSummary {
  role: Role;
}

// ---------------------------------------------------------------------------
// Leads & conversations
// ---------------------------------------------------------------------------

export interface Lead {
  id: string;
  businessId: string;
  /** WhatsApp identifier (E.164 number without "+", as Baileys reports it). */
  waIdentifier: string;
  name: string | null;
  /**
   * ASSUMPTION: the customer's WhatsApp profile photo, served or proxied by the
   * backend (never a WhatsApp CDN link, which expires). null = show initials.
   */
  avatarUrl: string | null;
  status: LeadStatus;
  assignedUser: UserSummary | null;
  followUpDueAt: ISODateString | null;
  source: string | null;
  notes: string | null;
  /** ASSUMPTION: actor + time of the latest status change (FR-12). */
  statusChangedBy: UserSummary | null;
  statusChangedAt: ISODateString | null;
  createdAt: ISODateString;
  updatedAt: ISODateString;
}

export interface Conversation {
  id: string;
  businessId: string;
  leadId: string;
  isAutomationPaused: boolean;
  /**
   * The person who paused automation. `null` while paused means the AI/system
   * handed off and nobody has claimed the conversation yet ("needs human").
   */
  pausedBy: UserSummary | null;
  pausedAt: ISODateString | null;
  handoffReason: HandoffReason | null;
  /** ASSUMPTION: last explicit resume, shown in the takeover bar (FR-10). */
  lastResumedBy: UserSummary | null;
  lastResumedAt: ISODateString | null;
}

export interface MessagePreview {
  body: string;
  direction: MessageDirection;
  author: MessageAuthor;
  deliveryState: DeliveryState;
  createdAt: ISODateString;
}

export interface ConversationSummary extends Conversation {
  lastMessage: MessagePreview | null;
}

/** ASSUMPTION: dashboard rows are returned pre-joined (lead + conversation). */
export interface LeadListItem {
  lead: Lead;
  conversation: ConversationSummary | null;
}

export interface Message {
  id: string;
  businessId: string;
  conversationId: string;
  direction: MessageDirection;
  author: MessageAuthor;
  /** Set when author is HUMAN. */
  sentBy: UserSummary | null;
  body: string;
  deliveryState: DeliveryState;
  /** Human-readable reason when deliveryState is FAILED. */
  failureReason: string | null;
  createdAt: ISODateString;
}

export interface HandoffEvent {
  id: string;
  businessId: string;
  conversationId: string;
  action: HandoffAction;
  /** `null` = the AI/system performed the action. */
  actor: UserSummary | null;
  reason: HandoffReason | null;
  createdAt: ISODateString;
}

export interface ConversationDetail {
  conversation: Conversation;
  lead: Lead;
}

// ---------------------------------------------------------------------------
// AI settings (business context the AI answers from)
// ---------------------------------------------------------------------------

/** ASSUMPTION: how the AI words its replies. */
export type AiTone = "FRIENDLY" | "PROFESSIONAL" | "PLAYFUL";

export interface CatalogItem {
  id: string;
  name: string;
  /** Free text so owners can write "₦18,500" or "from ₦9,500". */
  price: string;
  details: string;
}

export interface FaqItem {
  id: string;
  question: string;
  answer: string;
}

/**
 * ASSUMPTION: the business information the AI uses to answer customers
 * (GET/PUT /businesses/:id/ai-context). Owners edit it; staff can read it.
 */
export interface BusinessContext {
  businessId: string;
  about: string;
  catalog: CatalogItem[];
  faqs: FaqItem[];
  hours: string;
  deliveryAndPayment: string;
  tone: AiTone;
  greeting: string;
  /** Words or phrases that always send the chat to a person. */
  handoffTopics: string[];
  updatedAt: ISODateString;
  updatedBy: UserSummary | null;
}
