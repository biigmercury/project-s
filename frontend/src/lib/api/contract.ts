import type {
  AppNotification,
  BillingSummary,
  Broadcast,
  BroadcastEstimate,
  ChatSync,
  Contact,
  ContactList,
  ImportPreview,
  ImportResult,
  NotificationSettings,
  OptInStatus,
  ReviewItem,
  RoleDTO,
  ScheduledMessage,
  SortMode,
  WhatsAppNumber,
  BusinessMembership,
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
  /** v2: only leads with this opt-in status. */
  optIn?: OptInStatus;
  /** v2: only leads in this contact list. */
  listId?: string;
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

export interface SignUpInput {
  name: string;
  businessName: string;
  email: string;
  password: string;
}

export interface RoleInput {
  name: string;
  permissions: string[];
}

export interface ContactQuery {
  search?: string;
  listId?: string;
  optIn?: OptInStatus;
  limit?: number;
  cursor?: string;
}

export interface ImportConfirmInput {
  importId: string;
  /** Add to an existing list, or create one with this name. */
  listId?: string;
  newListName?: string;
  /** The owner confirms every contact messaged the business first. */
  messagedFirst: boolean;
}

export interface BroadcastInput {
  name: string;
  text: string;
  templateName?: string | null;
  /** null = every opted-in contact. */
  listId: string | null;
  /** null = send now. */
  scheduledAt?: ISODateString | null;
}

export interface ApiClient {
  // Auth -------------------------------------------------------------------
  /** 401 "Email or password is incorrect"; 429 after 10 attempts in 15 minutes. */
  /** Resolves with no session when a sign-in code was emailed; finish with verifyLogin. */
  login(input: LoginInput): Promise<SessionDTO | void>;
  verifyLogin(input: { email: string; code: string }): Promise<SessionDTO>;
  logout(): Promise<void>;
  /** 401 when nobody is signed in. */
  getSession(): Promise<SessionDTO>;
  updateProfile(input: { name: string }): Promise<SessionDTO>;
  /** PATCH /auth/me { tourCompleted: true }: the welcome tour won't show again on any device. */
  completeTour(): Promise<SessionDTO>;
  changePassword(input: { currentPassword: string; newPassword: string }): Promise<void>;
  /** 202: emails a 6-digit code. 409 when the email already has an account. */
  /** Resolves with a session when the server skips the emailed code (email not set up yet); otherwise void and a code is emailed. */
  signUp(input: SignUpInput): Promise<SessionDTO | void>;
  /** Signs in and creates the business. 400 for a wrong or expired code. */
  verifyEmail(input: { email: string; code: string }): Promise<SessionDTO>;
  resendCode(input: { email: string }): Promise<void>;
  /** Always 204, whether or not the email has an account. */
  forgotPassword(input: { email: string }): Promise<void>;
  resetPassword(input: { token: string; password: string }): Promise<void>;
  /** Where the browser goes to start Google sign-in. */
  googleSignInUrl(returnTo: string): string;
  /** Who invited you and to what, for the accept page. 404 for a used or expired link. */
  getInvite(token: string): Promise<{ email: string; businessName: string; roleName: string; invitedBy: string; hasAccount: boolean }>;
  /** POST /businesses: a new workspace (Add account); you become its owner. */
  createBusiness(input: { name: string }): Promise<BusinessMembership>;
  acceptInvite(token: string, input: { name?: string; password?: string }): Promise<SessionDTO>;

  // Conversations ------------------------------------------------------------
  listConversations(businessId: string, query: ConversationListQuery): Promise<Page<ConversationListItem>>;
  getConversationSummary(businessId: string): Promise<ConversationSummary>;
  getConversation(businessId: string, conversationId: string): Promise<ConversationDetail>;
  takeOver(businessId: string, conversationId: string): Promise<Conversation>;
  resume(businessId: string, conversationId: string): Promise<Conversation>;
  /** Handler only (or the owner): back to "needs a person", and every staff member is pinged again. */
  handBack(businessId: string, conversationId: string): Promise<Conversation>;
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

  // Team: members, invites, roles (writes are owner only) ----------------------
  listMembers(businessId: string): Promise<{ items: Member[] }>;
  inviteMember(businessId: string, input: { email: string; roleId: string }): Promise<Member>;
  resendInvite(businessId: string, userId: string): Promise<void>;
  /** A business always keeps one owner. */
  updateMember(businessId: string, userId: string, input: { roleId: string }): Promise<Member>;
  /** Chats they were handling go back to "needs a person". */
  removeMember(businessId: string, userId: string): Promise<void>;
  listRoles(businessId: string): Promise<{ items: RoleDTO[] }>;
  createRole(businessId: string, input: RoleInput): Promise<RoleDTO>;
  updateRole(businessId: string, roleId: string, input: Partial<RoleInput>): Promise<RoleDTO>;
  /** 409 while members still have this role. */
  deleteRole(businessId: string, roleId: string): Promise<void>;

  // Notifications ------------------------------------------------------------
  listNotifications(businessId: string, query: { unread?: boolean }): Promise<{ items: AppNotification[]; unread: number }>;
  markNotificationsRead(businessId: string, input: { ids: string[] } | { all: true }): Promise<void>;
  getNotificationSettings(businessId: string): Promise<NotificationSettings>;
  updateNotificationSettings(businessId: string, input: Partial<NotificationSettings>): Promise<NotificationSettings>;
  /** VAPID public key for the browser's push subscription; null when push isn't set up. */
  getPushPublicKey(): Promise<string | null>;
  savePushSubscription(subscription: PushSubscriptionJSON): Promise<void>;
  deletePushSubscription(endpoint: string): Promise<void>;

  // Contacts and lists ---------------------------------------------------------
  listContacts(businessId: string, query: ContactQuery): Promise<Page<Contact> & { total: number }>;
  listContactLists(businessId: string): Promise<{ items: ContactList[] }>;
  createContactList(businessId: string, input: { name: string }): Promise<ContactList>;
  renameContactList(businessId: string, listId: string, input: { name: string }): Promise<ContactList>;
  deleteContactList(businessId: string, listId: string): Promise<void>;
  /** Parses the file; saves nothing. CSV, Excel (.xlsx) or vCard (.vcf). */
  previewImport(businessId: string, file: File): Promise<ImportPreview>;
  confirmImport(businessId: string, input: ImportConfirmInput): Promise<ImportResult>;

  // Chat sync and sorting (owner) -------------------------------------------------
  getSync(businessId: string): Promise<ChatSync>;
  startSync(businessId: string, input: { sortMode: SortMode; consent: boolean }): Promise<ChatSync>;
  cancelSync(businessId: string): Promise<ChatSync>;
  listReview(businessId: string): Promise<{ items: ReviewItem[] }>;
  resolveReview(businessId: string, leadId: string, input: { status: LeadStatus }): Promise<void>;

  // Scheduled follow-ups ---------------------------------------------------------
  listScheduled(businessId: string, query: { leadId?: string; state?: "SCHEDULED" }): Promise<{ items: ScheduledMessage[] }>;
  scheduleMessage(businessId: string, input: { leadId: string; text: string; sendAt: ISODateString }): Promise<ScheduledMessage>;
  updateScheduled(businessId: string, id: string, input: { text?: string; sendAt?: ISODateString }): Promise<ScheduledMessage>;
  cancelScheduled(businessId: string, id: string): Promise<ScheduledMessage>;

  // Broadcasts (Owner + Manager) ---------------------------------------------------
  listBroadcasts(businessId: string): Promise<{ items: Broadcast[] }>;
  getBroadcast(businessId: string, id: string): Promise<Broadcast>;
  estimateBroadcast(businessId: string, input: { listId: string | null }): Promise<BroadcastEstimate>;
  sendBroadcast(businessId: string, input: BroadcastInput): Promise<Broadcast>;
  pauseBroadcast(businessId: string, id: string): Promise<Broadcast>;
  resumeBroadcast(businessId: string, id: string): Promise<Broadcast>;

  // Billing (Owner + Manager; limit is owner only) ----------------------------------
  getBilling(businessId: string, month?: string): Promise<BillingSummary>;
  setSpendLimit(businessId: string, input: { limitMinor: number | null }): Promise<BillingSummary>;

  // WhatsApp numbers (owner) --------------------------------------------------------
  listNumbers(businessId: string): Promise<{ items: WhatsAppNumber[] }>;
  addNumber(businessId: string, input: { label: string }): Promise<WhatsAppNumber>;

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
  /** Link by phone number instead of a QR (for people with one phone). The code then appears on `getWhatsApp().pairingCode`. */
  pairWhatsApp(businessId: string, phone: string): Promise<void>;

  // Stats ------------------------------------------------------------------
  getStats(businessId: string, period: StatsPeriod): Promise<Stats>;
  listUnmatched(businessId: string, limit?: number): Promise<{ items: UnmatchedMessage[] }>;
}
