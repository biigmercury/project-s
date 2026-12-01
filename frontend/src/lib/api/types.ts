/**
 * Frontend DTOs. They mirror the backend's JSON exactly (backend/API.md and
 * backend/src/api/serializers.ts in the project-s repo), so the mock and the
 * HTTP client return the same shapes and screens never need adapters.
 *
 * Never add provider credentials to these types; they never reach the browser.
 */

/** ISO-8601 timestamp string, e.g. "2026-12-01T14:05:00.000Z". */
export type ISODateString = string;

// ---------------------------------------------------------------------------
// Enums (string unions match the Prisma enums)
// ---------------------------------------------------------------------------

export type Role = "OWNER" | "STAFF";

export type LeadStatus = "NEW" | "ENGAGED" | "FOLLOW_UP" | "CONVERTED" | "LOST" | "OPTED_OUT";

/** The one label a card or conversation header shows (backend `displayState`). */
export type ConversationState =
  | "NEEDS_PERSON"
  | "PERSON_HANDLING"
  | "AUTO_REPLYING"
  | "CONVERTED"
  | "LOST"
  | "CLOSED";

/** AUTO = auto-reply on; HUMAN = a person took over; NEEDS_PERSON = paused, waiting for someone. */
export type AutomationMode = "AUTO" | "HUMAN" | "NEEDS_PERSON";

export type Direction = "INBOUND" | "OUTBOUND";
/** AUTOMATION = an auto-reply; USER = a team member (sender null = sent from the phone app). */
export type SenderType = "CUSTOMER" | "AUTOMATION" | "USER";
export type SendState = "RECEIVED" | "PENDING" | "SENT" | "FAILED";

export type EventType =
  | "HANDOFF_REQUESTED"
  | "TAKEN_OVER"
  | "RESUMED"
  | "CLOSED"
  | "REOPENED"
  | "STATUS_CHANGED"
  | "ASSIGNED"
  | "OPTED_OUT";

/** Server-computed; only set while the lead is FOLLOW_UP. Overdue once the due day has passed. */
export type FollowUpState = "NONE" | "DUE_LATER" | "DUE_TODAY" | "DUE_TOMORROW" | "OVERDUE";

export type ConnectionStatus = "DISCONNECTED" | "CONNECTING" | "WAITING_QR" | "CONNECTED";

// ---------------------------------------------------------------------------
// Identity & workspaces
// ---------------------------------------------------------------------------

export interface UserRef {
  id: string;
  name: string;
}

export interface CurrentUser extends UserRef {
  email: string;
}

export interface BusinessMembership {
  id: string;
  name: string;
  slug: string;
  role: Role;
}

/** POST /auth/login, GET /auth/me. */
export interface SessionDTO {
  user: CurrentUser;
  businesses: BusinessMembership[];
}

export interface Member extends UserRef {
  email: string;
  role: Role;
  joinedAt: ISODateString;
}

// ---------------------------------------------------------------------------
// Leads & conversations
// ---------------------------------------------------------------------------

export interface Lead {
  id: string;
  name: string | null;
  /** The customer's WhatsApp profile name. */
  profileName: string | null;
  /** name, else WhatsApp name, else phone. */
  displayName: string | null;
  /** Digits only, international format without "+". */
  phone: string | null;
  source: string | null;
  status: LeadStatus;
  statusSetBy: UserRef | null;
  statusSetByAutomation: boolean;
  statusSetAt: ISODateString | null;
  assignee: UserRef | null;
  followUpDueAt: ISODateString | null;
  followUpState: FollowUpState;
  notes: string | null;
  /** Replies (courses) the customer asked about, by reply title. */
  interests: string[];
  firstContactAt: ISODateString;
  lastMessageAt: ISODateString | null;
  /**
   * Frontend-only for now: the backend has no photo field (docs/api-contract.md
   * asks for one). Mock data fills it; the real API leaves it undefined, so
   * avatars fall back to initials.
   */
  avatarUrl?: string | null;
}

export interface Conversation {
  id: string;
  state: ConversationState;
  mode: AutomationMode;
  /** Shown under "Needs a person", e.g. `Asked about "payment"`. */
  handoffReason: string | null;
  modeChangedAt: ISODateString | null;
  takenOverBy: UserRef | null;
  closedAt: ISODateString | null;
  lastMessageAt: ISODateString | null;
  lead: Lead;
}

export interface LastMessage {
  text: string;
  senderType: SenderType;
  senderName: string | null;
  sendState: SendState;
  createdAt: ISODateString;
}

/** GET /conversations item. */
export interface ConversationListItem extends Conversation {
  lastMessage: LastMessage | null;
  /** The latest outbound message failed ("Last reply not sent"). */
  lastReplyFailed: boolean;
}

export interface TimelineMessage {
  kind: "message";
  id: string;
  createdAt: ISODateString;
  direction: Direction;
  senderType: SenderType;
  sender: UserRef | null;
  text: string;
  messageType: string;
  sendState: SendState;
  error: string | null;
}

export interface TimelineEvent {
  kind: "event";
  id: string;
  createdAt: ISODateString;
  type: EventType;
  /** null = the system did it. */
  actor: UserRef | null;
  detail: string | null;
}

export type TimelineItem = TimelineMessage | TimelineEvent;

/** GET /conversations/:id */
export interface ConversationDetail extends Conversation {
  timeline: TimelineItem[];
}

/** GET /conversations/summary */
export interface ConversationSummary {
  needsPerson: number;
  personHandling: number;
  statusCounts: Record<LeadStatus, number>;
  total: number;
}

/** GET /leads/follow-ups item. */
export interface FollowUpItem extends Lead {
  conversationId: string | null;
}

// ---------------------------------------------------------------------------
// Reply library & settings
// ---------------------------------------------------------------------------

export interface Reply {
  id: string;
  title: string;
  /** Sent exactly as written (WhatsApp formatting like *bold* is kept). */
  body: string;
  /** Name in the welcome menu. */
  menuLabel: string;
  menuOrder: number;
  /** Higher first when several replies match one message. */
  priority: number;
  active: boolean;
  updatedAt: ISODateString;
  /** Normalised (lowercase, no punctuation), sorted. */
  keywords: string[];
}

export type ReplyOutcome = "replies" | "menu" | "handoff" | "opt_out" | "none";

/** POST /replies/test */
export interface ReplyTestResult {
  outcome: ReplyOutcome;
  reason: string | null;
  messages: { replyId?: string; title?: string; matchedKeyword?: string; text: string }[];
}

export type Weekday = "mon" | "tue" | "wed" | "thu" | "fri" | "sat" | "sun";

export interface OpeningHours {
  open: string; // "09:00"
  close: string; // "17:00"
}

export type AfterHoursMode = "REPLIES_CONTINUE" | "AWAY_ONLY";

export interface SourceRule {
  phrase: string;
  source: string;
}

/** GET/PATCH /settings */
export interface BusinessSettings {
  businessId: string;
  autoReplyEnabled: boolean;
  welcomeMenuIntro: string;
  handoffMessage: string;
  handoffKeywords: string[];
  optOutKeywords: string[];
  greetingKeywords: string[];
  replyCooldownMinutes: number;
  groupingDelaySeconds: number;
  maxRepliesPerMessage: number;
  messageRetentionDays: number;
  businessHoursEnabled: boolean;
  timezone: string;
  businessHours: Partial<Record<Weekday, OpeningHours | null>>;
  afterHoursMode: AfterHoursMode;
  afterHoursMessage: string;
  sourceRules: SourceRule[];
  updatedAt: ISODateString;
}

// ---------------------------------------------------------------------------
// WhatsApp connection & stats
// ---------------------------------------------------------------------------

export interface WhatsAppConnection {
  status: ConnectionStatus;
  phone: string | null;
  connectedAt: ISODateString | null;
  lastError: string | null;
  /** PNG data URL to scan while status is WAITING_QR; refreshes about every 20 seconds. */
  qr: string | null;
}

export type StatsPeriod = "today" | "7d" | "30d";

/** GET /stats */
export interface Stats {
  period: StatsPeriod;
  since: ISODateString;
  leads: {
    /** Missing statuses mean zero. */
    byStatus: Partial<Record<LeadStatus, number>>;
    newInPeriod: number;
  };
  needsPerson: number;
  connection: { status: ConnectionStatus; phone: string | null; lastError: string | null };
  messages: { inbound: number; automatedSent: number; staffSent: number; failed: number };
  automation: { repliesSent: number; menusSent: number; handoffs: number; afterHours: number };
  topReplies: { replyId: string | null; title: string; count: number }[];
}

/** GET /stats/unmatched item. */
export interface UnmatchedMessage {
  id: string;
  /** MENU = first time (menu sent); HANDOFF = still not understood after the menu. */
  outcome: "MENU" | "HANDOFF";
  text: string;
  receivedAt: ISODateString;
  conversationId: string;
  leadName: string | null;
}
