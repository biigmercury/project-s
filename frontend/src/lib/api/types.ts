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

/** CUSTOM = a role the owner built from a list of actions (see `roleName` and `permissions`). */
export type Role = "OWNER" | "MANAGER" | "STAFF" | "CUSTOM";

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
  | "OPTED_OUT"
  | "HANDED_BACK";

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
  /**
   * When they finished or skipped the welcome tour. null = not yet, so the tour
   * shows once (new sign-ups and people who join through an invite). Missing
   * (an older backend) counts as done, so the tour never nags.
   */
  tourCompletedAt?: string | null;
}

export interface BusinessMembership {
  id: string;
  name: string;
  slug: string;
  role: Role;
  /** The role record; built-in roles use their own name as id (e.g. "MANAGER"). */
  roleId?: string;
  /** Custom role name, e.g. "HR". Built-in roles may leave it out. */
  roleName?: string;
  /** Action keys this member can do. When missing, the built-in defaults for `role` apply. */
  permissions?: string[];
}

/** POST /auth/login, GET /auth/me. */
export interface SessionDTO {
  user: CurrentUser;
  businesses: BusinessMembership[];
}

export type MemberStatus = "ACTIVE" | "INVITED";

export interface Member extends UserRef {
  email: string;
  role: Role;
  roleId?: string;
  roleName?: string;
  /** INVITED = the email link hasn't been accepted yet (name may be empty). */
  status?: MemberStatus;
  joinedAt: ISODateString;
}

/** GET /roles item. Built-in roles have `builtIn: true` and can't be edited. */
export interface RoleDTO {
  id: string;
  name: string;
  role: Role;
  builtIn: boolean;
  permissions: string[];
  memberCount: number;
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
  /** v2: whether this contact can get broadcasts and follow-ups. Missing on older backends. */
  optIn?: OptInStatus;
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
  /** 8-character code to type into WhatsApp when linking by phone number; lasts about 2 minutes. */
  pairingCode?: string | null;
  /** v2, optional: the WhatsApp profile of the connected number (name and photo URL), for the sidebar. */
  profileName?: string | null;
  profilePhotoUrl?: string | null;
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

// ---------------------------------------------------------------------------
// Notifications (v2: "needs a person" pings to every staff member)
// ---------------------------------------------------------------------------

export type NotificationType = "NEEDS_PERSON" | "HANDED_BACK" | "BROADCAST_DONE" | "IMPORT_DONE" | "SPEND_LIMIT";

/** GET /notifications item. */
export interface AppNotification {
  id: string;
  type: NotificationType;
  conversationId: string | null;
  /** Ready to show, e.g. "Ifeoma Nwosu needs a person: asked about payment". */
  text: string;
  createdAt: ISODateString;
  readAt: ISODateString | null;
}

/** GET/PATCH /notifications/settings (per user, per business). */
export interface NotificationSettings {
  needsPerson: boolean;
  handedBack: boolean;
  broadcastDone: boolean;
  /** Play a sound for in-app pings while the app is open. */
  sound: boolean;
}

// ---------------------------------------------------------------------------
// Contacts, lists and opt-in (v2)
// ---------------------------------------------------------------------------

/** OPTED_IN = they messaged first or ticked a form; UNKNOWN = imported without proof; OPTED_OUT = sent STOP. */
export type OptInStatus = "OPTED_IN" | "UNKNOWN" | "OPTED_OUT";

export interface ContactList {
  id: string;
  name: string;
  contactCount: number;
  optedInCount: number;
  createdAt: ISODateString;
}

/** GET /contacts item: a lead seen from the contacts side. */
export interface Contact {
  id: string;
  name: string | null;
  phone: string;
  optIn: OptInStatus;
  optInSource: string | null;
  listIds: string[];
  /** The lead's conversation, when one exists. */
  conversationId: string | null;
  createdAt: ISODateString;
}

export type ImportFileType = "CSV" | "EXCEL" | "VCARD";

/** POST /contacts/import/preview: nothing is saved yet. */
export interface ImportPreview {
  importId: string;
  fileName: string;
  fileType: ImportFileType;
  total: number;
  new: number;
  duplicates: number;
  invalid: number;
  /** First rows as they'll be saved, for the preview table. */
  sample: { name: string | null; phone: string; status: "NEW" | "DUPLICATE" | "INVALID"; reason?: string }[];
}

export interface ImportResult {
  added: number;
  updated: number;
  skipped: number;
  listId: string | null;
}

// ---------------------------------------------------------------------------
// Chat sync and sorting (v2)
// ---------------------------------------------------------------------------

export type SortMode = "MANUAL" | "AUTOMATIC";
export type SyncStatus = "NOT_STARTED" | "SYNCING" | "SORTING" | "DONE" | "FAILED";

/** GET /sync */
export interface ChatSync {
  status: SyncStatus;
  sortMode: SortMode | null;
  /** The owner agreed to recent chats being read for sorting. */
  consentAt: ISODateString | null;
  chatsFound: number;
  chatsSorted: number;
  /** Low-confidence chats waiting for a person to pick a status. */
  needsReview: number;
  startedAt: ISODateString | null;
  finishedAt: ISODateString | null;
}

/** GET /sync/review item. */
export interface ReviewItem {
  leadId: string;
  conversationId: string;
  name: string | null;
  phone: string;
  /** The model's best guess and how sure it is (0–1). */
  suggestedStatus: LeadStatus;
  confidence: number;
  lastMessage: string;
}

// ---------------------------------------------------------------------------
// Scheduled follow-ups (v2)
// ---------------------------------------------------------------------------

export type ScheduledState = "SCHEDULED" | "SENT" | "CANCELLED" | "FAILED";
export type CancelReason = "REPLIED" | "OPTED_OUT" | "CONVERTED" | "LOST" | "BY_USER" | "CAP_REACHED" | "IGNORED";

export interface ScheduledMessage {
  id: string;
  leadId: string;
  conversationId: string | null;
  leadName: string | null;
  text: string;
  sendAt: ISODateString;
  state: ScheduledState;
  cancelReason: CancelReason | null;
  createdBy: UserRef | null;
  createdAt: ISODateString;
}

// ---------------------------------------------------------------------------
// Broadcasts (v2, Owner + Manager)
// ---------------------------------------------------------------------------

export type BroadcastState = "DRAFT" | "SENDING" | "PAUSED" | "DONE" | "FAILED";

/** POST /broadcasts/estimate: who gets it and what it costs, before sending. */
export interface BroadcastEstimate {
  recipients: number;
  skippedOptedOut: number;
  skippedNoOptIn: number;
  /** Total in the business's currency, minor units (kobo). */
  costMinor: number;
  currency: string;
  /** Minutes to send at the safe pace. */
  durationMinutes: number;
  /** Spend left this month after this broadcast; null = no limit set. */
  remainingAfterMinor: number | null;
}

export interface Broadcast {
  id: string;
  name: string;
  text: string;
  templateName: string | null;
  listId: string | null;
  listName: string | null;
  state: BroadcastState;
  /** null = send now. */
  scheduledAt: ISODateString | null;
  startedAt: ISODateString | null;
  finishedAt: ISODateString | null;
  counts: { total: number; sent: number; delivered: number; read: number; replied: number; failed: number };
  costMinor: number;
  currency: string;
  createdBy: UserRef | null;
  createdAt: ISODateString;
}

// ---------------------------------------------------------------------------
// Billing (v2, Owner + Manager)
// ---------------------------------------------------------------------------

export type CostCategory = "AUTO_REPLY" | "STAFF_REPLY" | "FOLLOW_UP" | "BROADCAST" | "TEMPLATE";

/** GET /billing?month=YYYY-MM */
export interface BillingSummary {
  month: string;
  currency: string;
  spentMinor: number;
  /** Owner-set monthly limit; null = none. */
  limitMinor: number | null;
  /** What reaching the limit does (to confirm with the founder). */
  limitAction: "WARN" | "BLOCK";
  byCategory: { category: CostCategory; messages: number; costMinor: number }[];
  /** Price per message by category, as charged. */
  prices: { category: CostCategory; unitMinor: number; note: string }[];
  daily: { date: string; costMinor: number }[];
}

// ---------------------------------------------------------------------------
// WhatsApp numbers (v2: more than one per business)
// ---------------------------------------------------------------------------

export interface WhatsAppNumber {
  id: string;
  label: string;
  phone: string | null;
  status: ConnectionStatus;
  provider: "BAILEYS" | "CLOUD_API";
  connectedAt: ISODateString | null;
}
