import type {
  BusinessSettings,
  Conversation,
  ConversationDetail,
  ConversationListItem,
  ConversationSummary,
  FollowUpItem,
  ISODateString,
  Lead,
  LeadStatus,
  Member,
  Reply,
  ReplyTestResult,
  SessionDTO,
  Stats,
  StatsPeriod,
  TimelineMessage,
  UnmatchedMessage,
  WhatsAppConnection,
} from "./types";

/**
 * The single seam between UI and backend: one method per endpoint in
 * backend/API.md. The HTTP client and the mock client both implement it, so
 * screens never know which one they're using.
 *
 * Every business-owned call takes `businessId`; the backend checks membership.
 */

/** "me" | "unassigned" | a user id. */
export type AssigneeFilter = string;

export type ListedState = "NEEDS_PERSON" | "PERSON_HANDLING" | "AUTO_REPLYING" | "CLOSED";

/** GET /conversations query. Needs-a-person first, then newest activity. */
export interface ConversationListQuery {
  search?: string;
  assignee?: AssigneeFilter;
  since?: "today" | "7d" | "30d";
  status?: LeadStatus;
  state?: ListedState;
  /** 1–100, default 50. */
  limit?: number;
  cursor?: string;
}

export interface Page<T> {
  items: T[];
  nextCursor: string | null;
}

export interface LoginInput {
  email: string;
  password: string;
}

export interface UpdateLeadInput {
  name?: string | null;
  source?: string | null;
  notes?: string | null;
  status?: LeadStatus;
  assigneeId?: string | null;
  followUpDueAt?: ISODateString | null;
}

export interface ReplyInput {
  title: string;
  body: string;
  menuLabel: string;
  menuOrder?: number;
  priority?: number;
  active?: boolean;
  keywords: string[];
}

export type UpdateSettingsInput = Partial<Omit<BusinessSettings, "businessId" | "updatedAt">>;

export interface ExportQuery {
  status?: LeadStatus;
  ids?: string[];
  includeMessages?: boolean;
}

export interface ApiClient {
  // Auth -------------------------------------------------------------------
  /** 401 "Email or password is incorrect"; 429 after 10 attempts in 15 minutes. */
  login(input: LoginInput): Promise<SessionDTO>;
  logout(): Promise<void>;
  /** 401 when nobody is signed in. */
  getSession(): Promise<SessionDTO>;
  updateProfile(input: { name: string }): Promise<SessionDTO>;
  changePassword(input: { currentPassword: string; newPassword: string }): Promise<void>;

  // Conversations ------------------------------------------------------------
  listConversations(businessId: string, query: ConversationListQuery): Promise<Page<ConversationListItem>>;
  getConversationSummary(businessId: string): Promise<ConversationSummary>;
  getConversation(businessId: string, conversationId: string): Promise<ConversationDetail>;
  takeOver(businessId: string, conversationId: string): Promise<Conversation>;
  resume(businessId: string, conversationId: string): Promise<Conversation>;
  closeConversation(businessId: string, conversationId: string): Promise<Conversation>;
  reopenConversation(businessId: string, conversationId: string): Promise<Conversation>;
  /** Only after take-over (409 otherwise, or if the customer opted out). */
  sendMessage(businessId: string, conversationId: string, text: string): Promise<TimelineMessage>;
  retryMessage(businessId: string, conversationId: string, messageId: string): Promise<{ id: string; sendState: "PENDING" }>;

  // Leads ------------------------------------------------------------------
  updateLead(businessId: string, leadId: string, input: UpdateLeadInput): Promise<Lead>;
  /** Owner only: deletes the lead and all its messages. */
  deleteLead(businessId: string, leadId: string): Promise<void>;
  /** Leads in Follow-up, soonest due first. */
  listFollowUps(businessId: string, query: { assignee?: AssigneeFilter }): Promise<{ items: FollowUpItem[] }>;
  /** CSV text (with BOM), built by the server. */
  exportLeadsCsv(businessId: string, query: ExportQuery): Promise<string>;
  /** One chat as a single table: Customer, Phone, Time, From, Sender, Message, Status. */
  exportChatCsv(businessId: string, leadId: string): Promise<string>;

  // Members ----------------------------------------------------------------
  listMembers(businessId: string): Promise<{ items: Member[] }>;

  // Reply library & settings (writes are owner only) ------------------------
  listReplies(businessId: string): Promise<{ items: Reply[] }>;
  /** 409 when a keyword is already used by another reply. */
  createReply(businessId: string, input: ReplyInput): Promise<Reply>;
  updateReply(businessId: string, replyId: string, input: Partial<ReplyInput>): Promise<Reply>;
  deleteReply(businessId: string, replyId: string): Promise<void>;
  setReplyOrder(businessId: string, order: string[]): Promise<void>;
  /** What would be sent for this message; sends nothing. */
  testReply(businessId: string, text: string): Promise<ReplyTestResult>;
  getSettings(businessId: string): Promise<BusinessSettings>;
  updateSettings(businessId: string, input: UpdateSettingsInput): Promise<BusinessSettings>;

  // WhatsApp connection (actions are owner only) ------------------------------
  getWhatsApp(businessId: string): Promise<WhatsAppConnection>;
  whatsAppAction(businessId: string, action: "connect" | "disconnect" | "reconnect"): Promise<void>;

  // Stats ------------------------------------------------------------------
  getStats(businessId: string, period: StatsPeriod): Promise<Stats>;
  listUnmatched(businessId: string, limit?: number): Promise<{ items: UnmatchedMessage[] }>;
}
