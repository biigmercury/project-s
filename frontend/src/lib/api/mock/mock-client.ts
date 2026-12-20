import type { ApiClient, ConversationListQuery, Page, ReplyInput, UpdateSettingsInput } from "../contract";
import { ApiError } from "../errors";
import type {
  BusinessSettings,
  Conversation,
  ConversationListItem,
  ConversationState,
  EventType,
  FollowUpState,
  Lead,
  LeadStatus,
  Member,
  Reply,
  Role,
  SessionDTO,
  Stats,
  StatsPeriod,
  TimelineItem,
  TimelineMessage,
  UserRef,
} from "../types";
import { buildMenuText, decide, normalize, type LibraryReply } from "@/lib/domain/matcher";
import { permissionsOf, ROLE_LABEL, type Permission } from "@/lib/session/permissions";
import { cancelScheduledFor, createV2Methods, notifyStaff, setOptIn } from "./mock-v2";
import {
  buildSeed,
  USERS,
  type ConversationRow,
  type LeadRow,
  type MessageRow,
  type MockDb,
  type MembershipRow,
  type MockUser,
} from "./seed";

/**
 * In-memory ApiClient that behaves like the project-s backend (backend/API.md):
 * same shapes, same rules, same error messages, tenant checks on every call.
 * Data resets on page reload; the signed-in user survives it (localStorage).
 */

let db: MockDb = buildSeed();

// ---------------------------------------------------------------------------
// Signed-in user (persisted so a reload keeps you signed in)
// ---------------------------------------------------------------------------

const MOCK_USER_KEY = "aba.mockUserId";

function readStorage(key: string): string | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** Missing key = first visit: signed in as Amara so the demo opens on data. "" = signed out. */
function signedInUserId(): string | null {
  const stored = readStorage(MOCK_USER_KEY);
  if (stored === null) return USERS.amara.id;
  return stored || null;
}

function setSignedInUser(userId: string | null) {
  try {
    window.localStorage.setItem(MOCK_USER_KEY, userId ?? "");
  } catch {
    // Private mode: the choice lasts for this page only.
  }
}

// ---------------------------------------------------------------------------
// Settings for the dev panel
// ---------------------------------------------------------------------------

export interface MockSettings {
  /** Base latency in ms; each response adds up to 50% jitter. */
  latencyMs: number;
  /** The next API call rejects with a 500. */
  failNextRequest: boolean;
  /** The next outbound message ends up FAILED instead of SENT. */
  failNextSend: boolean;
}

export const mockSettings: MockSettings = { latencyMs: 300, failNextRequest: false, failNextSend: false };

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const clone = <T>(value: T): T => structuredClone(value);
const nowIso = () => new Date().toISOString();
const newId = (prefix: string) => `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
const DAY_MS = 86_400_000;

async function respond<T>(produce: () => T): Promise<T> {
  const jitter = Math.random() * mockSettings.latencyMs * 0.5;
  await new Promise((resolve) => setTimeout(resolve, mockSettings.latencyMs + jitter));
  if (mockSettings.failNextRequest) {
    mockSettings.failNextRequest = false;
    throw new ApiError(500, "SERVER_ERROR", "Something went wrong");
  }
  return clone(produce());
}

const badRequest = (message: string) => new ApiError(400, "VALIDATION_FAILED", message);
const conflict = (message: string) => new ApiError(409, "CONFLICT", message);
const notFound = (message = "Not found") => new ApiError(404, "NOT_FOUND", message);
// Link-by-number codes in the mock, per business.
const pairingCodes = new Map<string, string>();

function me(): MockUser {
  const user = db.users.find((u) => u.id === signedInUserId());
  if (!user) throw new ApiError(401, "UNAUTHENTICATED", "Please sign in");
  return user;
}

function roleRowOf(m: MembershipRow) {
  return m.role === "CUSTOM" ? db.roles.find((r) => r.id === m.roleId && r.businessId === m.businessId) : undefined;
}

/** What /auth/me says about one membership: role name and the actions it allows. */
function membershipInfo(m: MembershipRow): { roleId: string; roleName: string; permissions: string[] } {
  const custom = roleRowOf(m);
  const permissions = [...permissionsOf({ role: m.role, permissions: custom?.permissions })];
  return { roleId: custom?.id ?? m.role, roleName: custom?.name ?? ROLE_LABEL[m.role], permissions };
}

interface Access {
  user: MockUser;
  role: Role;
  can: (permission: Permission) => boolean;
}

/** Same response for "not a member" and "no such business" (backend requireMember). */
function requireMember(businessId: string, permission?: Permission): Access {
  const user = me();
  const membership = db.memberships.find((m) => m.userId === user.id && m.businessId === businessId && !m.invited);
  if (!membership) throw notFound("Business not found");
  const allowed = new Set(membershipInfo(membership).permissions);
  if (permission && !allowed.has(permission as Permission)) {
    throw new ApiError(403, "FORBIDDEN", "Your role doesn't allow this. Ask the business owner.");
  }
  return { user, role: membership.role, can: (p) => allowed.has(p) };
}

function userRef(id: string | null): UserRef | null {
  if (!id) return null;
  const user = db.users.find((u) => u.id === id);
  return user ? { id: user.id, name: user.name } : null;
}

/** Demo accounts already "saw" the tour; sign up or accept an invite in the mock to see it. */
const SEEDED_TOUR_DONE = "2026-11-01T09:00:00.000Z";

function session(userId: string): SessionDTO {
  const user = db.users.find((u) => u.id === userId)!;
  return {
    user: { id: user.id, name: user.name, email: user.email, tourCompletedAt: user.tourCompletedAt === undefined ? SEEDED_TOUR_DONE : user.tourCompletedAt },
    businesses: db.memberships
      .filter((m) => m.userId === userId && !m.invited)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .map((m) => {
        const b = db.businesses.find((x) => x.id === m.businessId)!;
        return { id: b.id, name: b.name, slug: b.slug, role: m.role, ...membershipInfo(m) };
      }),
  };
}

function followUpState(due: string | null, now = new Date()): FollowUpState {
  if (!due) return "NONE";
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  const t = new Date(due).getTime();
  if (t < start.getTime()) return "OVERDUE";
  if (t < start.getTime() + DAY_MS) return "DUE_TODAY";
  if (t < start.getTime() + 2 * DAY_MS) return "DUE_TOMORROW";
  return "DUE_LATER";
}

function serializeLead(l: LeadRow): Lead {
  return {
    id: l.id,
    name: l.name,
    profileName: l.profileName,
    displayName: l.name ?? l.profileName ?? l.phone ?? null,
    phone: l.phone,
    source: l.source,
    status: l.status,
    statusSetBy: userRef(l.statusSetById),
    statusSetByAutomation: l.statusSetByAutomation,
    statusSetAt: l.statusSetAt,
    assignee: userRef(l.assigneeId),
    followUpDueAt: l.followUpDueAt,
    followUpState: l.status === "FOLLOW_UP" ? followUpState(l.followUpDueAt) : "NONE",
    notes: l.notes,
    interests: l.interests,
    firstContactAt: l.firstContactAt,
    lastMessageAt: l.lastMessageAt,
    avatarUrl: l.avatarUrl,
    optIn: db.optIns.find((o) => o.leadId === l.id)?.status ?? "UNKNOWN",
  };
}

function displayState(c: ConversationRow, lead: LeadRow): ConversationState {
  if (c.mode === "NEEDS_PERSON") return "NEEDS_PERSON";
  if (c.mode === "HUMAN") return "PERSON_HANDLING";
  if (c.closedAt) return "CLOSED";
  if (lead.status === "CONVERTED") return "CONVERTED";
  if (lead.status === "LOST" || lead.status === "OPTED_OUT") return "LOST";
  return "AUTO_REPLYING";
}

const leadOf = (c: ConversationRow) => db.leads.find((l) => l.id === c.leadId)!;

function serializeConversation(c: ConversationRow): Conversation {
  const lead = leadOf(c);
  return {
    id: c.id,
    state: displayState(c, lead),
    mode: c.mode,
    handoffReason: c.handoffReason,
    modeChangedAt: c.modeChangedAt,
    takenOverBy: userRef(c.takenOverById),
    closedAt: c.closedAt,
    lastMessageAt: c.lastMessageAt,
    lead: serializeLead(lead),
  };
}

function serializeMessage(m: MessageRow): TimelineMessage {
  return {
    kind: "message",
    id: m.id,
    createdAt: m.createdAt,
    direction: m.direction,
    senderType: m.senderType,
    sender: userRef(m.sentById),
    text: m.text,
    messageType: m.messageType,
    sendState: m.sendState,
    error: m.error,
  };
}

function findConversation(businessId: string, conversationId: string): ConversationRow {
  const c = db.conversations.find((x) => x.id === conversationId && x.businessId === businessId);
  if (!c) throw notFound("Conversation not found");
  return c;
}

function findLead(businessId: string, leadId: string): LeadRow {
  const l = db.leads.find((x) => x.id === leadId && x.businessId === businessId);
  if (!l) throw notFound("Lead not found");
  return l;
}

/** Handling lock: while someone handles a chat, only roles that may view locked chats can open it. */
function assertCanOpen(c: ConversationRow, userId: string, can: (p: Permission) => boolean) {
  if (c.mode !== "HUMAN" || !c.takenOverById || c.takenOverById === userId) return;
  if (can("conversation:view-locked")) return;
  const name = userRef(c.takenOverById)?.name ?? "A teammate";
  throw new ApiError(403, "CONVERSATION_LOCKED", `${name} is handling this chat`);
}

function assertHandlerOrOwner(c: ConversationRow, userId: string, role: Role) {
  if (!c.takenOverById || c.takenOverById === userId || role === "OWNER") return;
  throw conflict(`Only ${userRef(c.takenOverById)?.name ?? "the person handling it"} can do this while they're handling the chat`);
}

function addEvent(conversationId: string, type: EventType, actorId: string | null, detail: string | null = null) {
  db.events.push({ id: newId("evt"), conversationId, type, actorId, detail, createdAt: nowIso() });
}

function touch(c: ConversationRow) {
  const at = nowIso();
  c.lastMessageAt = at;
  leadOf(c).lastMessageAt = at;
}

/** Outbound PENDING → SENT (or FAILED when the dev panel says so), like the send worker. */
function settle(messageId: string, delayMs = 900) {
  setTimeout(() => {
    const m = db.messages.find((x) => x.id === messageId);
    if (!m || m.sendState !== "PENDING") return;
    if (mockSettings.failNextSend) {
      mockSettings.failNextSend = false;
      m.sendState = "FAILED";
      m.error = "WhatsApp didn't accept the message. Try again.";
    } else {
      m.sendState = "SENT";
    }
  }, delayMs);
}

function library(businessId: string): LibraryReply[] {
  return db.replies
    .filter((r) => r.businessId === businessId && r.active)
    .map((r) => ({ id: r.id, title: r.title, menuLabel: r.menuLabel, menuOrder: r.menuOrder, priority: r.priority, keywords: r.keywords }));
}

const settingsFor = (businessId: string) => db.settings.find((s) => s.businessId === businessId)!;

function serializeReply(r: MockDb["replies"][number]): Reply {
  const { businessId: _b, ...rest } = r;
  void _b;
  return { ...rest, keywords: [...r.keywords].sort() };
}

function validateReply(input: Partial<ReplyInput>, partial: boolean): Partial<ReplyInput> & { keywords?: string[] } {
  const out: Partial<ReplyInput> = { ...input };
  const req = (key: keyof ReplyInput, ok: boolean, message: string) => {
    if ((!partial || input[key] !== undefined) && !ok) throw badRequest(`${key}: ${message}`);
  };
  req("title", Boolean(input.title?.trim()) && (input.title?.trim().length ?? 0) <= 120, "Title is required (120 characters max)");
  req("body", Boolean(input.body) && (input.body?.length ?? 0) <= 4000, "Message is required (4000 characters max)");
  req("menuLabel", Boolean(input.menuLabel?.trim()) && (input.menuLabel?.trim().length ?? 0) <= 60, "Menu name is required (60 characters max)");
  if (input.keywords !== undefined || !partial) {
    const keywords = [...new Set((input.keywords ?? []).map(normalize).filter(Boolean))];
    if (keywords.length === 0) throw badRequest("keywords: Add at least one keyword");
    if (keywords.length > 50) throw badRequest("keywords: At most 50 keywords");
    out.keywords = keywords;
  }
  if (input.title) out.title = input.title.trim();
  if (input.menuLabel) out.menuLabel = input.menuLabel.trim();
  return out;
}

function assertKeywordsFree(businessId: string, keywords: string[], exceptId?: string) {
  const taken = db.replies
    .filter((r) => r.businessId === businessId && r.id !== exceptId)
    .flatMap((r) => r.keywords.filter((k) => keywords.includes(k)).map((k) => `"${k}" is already used by "${r.title}"`));
  if (taken.length) throw conflict(taken.join("; "));
}

const PASSWORD_RULE = /^(?=.*[A-Za-z])(?=.*\d).{8,200}$/;

function periodStart(period: StatsPeriod): number {
  const d = new Date();
  if (period === "today") d.setHours(0, 0, 0, 0);
  else d.setDate(d.getDate() - (period === "7d" ? 7 : 30));
  return d.getTime();
}

function csvCell(value: string): string {
  let v = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  if (/[",\r\n]/.test(v)) v = `"${v.replace(/"/g, '""')}"`;
  return v;
}

/** A recognisable placeholder "QR" (not scannable) for the mock pairing flow. */
function fakeQr(): string {
  const cells: string[] = [];
  let seed = Date.now() % 9973;
  for (let y = 0; y < 25; y++) {
    for (let x = 0; x < 25; x++) {
      seed = (seed * 9301 + 49297) % 233280;
      const finder = (x < 7 && y < 7) || (x > 17 && y < 7) || (x < 7 && y > 17);
      const on = finder ? (x % 6 === 0 || y % 6 === 0 || (x % 6 > 1 && x % 6 < 5 && y % 6 > 1 && y % 6 < 5)) : seed / 233280 > 0.5;
      if (on) cells.push(`<rect x="${x}" y="${y}" width="1" height="1"/>`);
    }
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-2 -2 29 29" shape-rendering="crispEdges"><rect x="-2" y="-2" width="29" height="29" fill="#fff"/><g fill="#0d0f0b">${cells.join("")}</g></svg>`;
  return `data:image/svg+xml;base64,${typeof btoa === "function" ? btoa(svg) : ""}`;
}

function serializeMember(m: MembershipRow): Member {
  const u = db.users.find((x) => x.id === m.userId)!;
  const { roleId, roleName } = membershipInfo(m);
  return { id: u.id, name: u.name, email: u.email, role: m.role, roleId, roleName, status: m.invited ? "INVITED" : "ACTIVE", joinedAt: m.createdAt };
}

const v2 = createV2Methods({
  db: () => db,
  respond,
  me,
  requireMember,
  session,
  setSignedInUser,
  userRef,
  serializeMember,
  findConversation,
  findLead,
  leadOf,
  addEvent,
  touch,
  settle,
  nowIso,
  newId,
  badRequest,
  conflict,
  notFound,
  passwordRule: PASSWORD_RULE,
});

// ---------------------------------------------------------------------------
// The client
// ---------------------------------------------------------------------------

export const mockClient: ApiClient = {
  ...v2,
  // Auth ---------------------------------------------------------------------
  login: ({ email, password }) =>
    respond(() => {
      const user = db.users.find((u) => u.email.toLowerCase() === email.trim().toLowerCase());
      if (!user || user.password !== password) {
        throw new ApiError(401, "INVALID_CREDENTIALS", "Email or password is incorrect");
      }
      setSignedInUser(user.id);
      return session(user.id);
    }),

  verifyLogin: ({ email, code }) =>
    respond(() => {
      const user = db.users.find((u) => u.email.toLowerCase() === email.trim().toLowerCase());
      if (!user || code !== "123456") throw badRequest("That code is wrong or has expired");
      setSignedInUser(user.id);
      return session(user.id);
    }),

  logout: () =>
    respond(() => {
      setSignedInUser(null);
    }),

  getSession: () => respond(() => session(me().id)),

  updateProfile: ({ name }) =>
    respond(() => {
      const user = me();
      if (!name.trim() || name.trim().length > 120) throw badRequest("name: Enter your name (120 characters max)");
      user.name = name.trim();
      return session(user.id);
    }),

  completeTour: () =>
    respond(() => {
      const user = me();
      user.tourCompletedAt ??= nowIso();
      return session(user.id);
    }),

  changePassword: ({ currentPassword, newPassword }) =>
    respond(() => {
      const user = me();
      if (user.password !== currentPassword) throw badRequest("Current password is incorrect");
      if (newPassword.length < 8) throw badRequest("newPassword: Password must be at least 8 characters");
      if (!PASSWORD_RULE.test(newPassword)) throw badRequest("newPassword: Password must contain letters and numbers");
      user.password = newPassword;
    }),

  // Conversations ----------------------------------------------------------------
  listConversations: (businessId, q: ConversationListQuery) =>
    respond((): Page<ConversationListItem> => {
      const { user } = requireMember(businessId);
      const limit = Math.min(Math.max(q.limit ?? 50, 1), 100);
      const search = q.search?.trim().toLowerCase();
      const digits = q.search?.replace(/\D/g, "") ?? "";
      let since: number | null = null;
      if (q.since) {
        const d = new Date();
        if (q.since === "today") d.setHours(0, 0, 0, 0);
        else d.setDate(d.getDate() - (q.since === "7d" ? 7 : 30));
        since = d.getTime();
      }
      const modeRank = { NEEDS_PERSON: 0, HUMAN: 1, AUTO: 2 } as const;

      const rows = db.conversations
        .filter((c) => c.businessId === businessId)
        .filter((c) => {
          const lead = leadOf(c);
          if (q.status && lead.status !== q.status) return false;
          if (q.assignee === "me" && lead.assigneeId !== user.id) return false;
          if (q.assignee === "unassigned" && lead.assigneeId !== null) return false;
          if (q.assignee && q.assignee !== "me" && q.assignee !== "unassigned" && lead.assigneeId !== q.assignee) return false;
          if (search) {
            const nameHit = [lead.name, lead.profileName].some((n) => n?.toLowerCase().includes(search));
            const phoneHit = digits.length >= 3 && (lead.phone ?? "").includes(digits);
            if (!nameHit && !phoneHit) return false;
          }
          if (since !== null && (!c.lastMessageAt || new Date(c.lastMessageAt).getTime() < since)) return false;
          if (q.optIn && (db.optIns.find((o) => o.leadId === lead.id)?.status ?? "UNKNOWN") !== q.optIn) return false;
          if (q.listId && !db.listMembers.some((m) => m.listId === q.listId && m.leadId === lead.id)) return false;
          if (q.state === "NEEDS_PERSON" && c.mode !== "NEEDS_PERSON") return false;
          if (q.state === "PERSON_HANDLING" && c.mode !== "HUMAN") return false;
          if (q.state === "AUTO_REPLYING" && (c.mode !== "AUTO" || c.closedAt)) return false;
          if (q.state === "CLOSED" && !c.closedAt) return false;
          return true;
        })
        .sort(
          (a, b) =>
            modeRank[a.mode] - modeRank[b.mode] ||
            (b.lastMessageAt ?? "").localeCompare(a.lastMessageAt ?? "") ||
            a.id.localeCompare(b.id),
        );

      const start = q.cursor ? rows.findIndex((c) => c.id === q.cursor) + 1 : 0;
      const page = rows.slice(start, start + limit);
      return {
        items: page.map((c) => {
          const messages = db.messages.filter((m) => m.conversationId === c.id).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
          const last = messages.at(-1);
          const lastOutbound = messages.filter((m) => m.direction === "OUTBOUND").at(-1);
          return {
            ...serializeConversation(c),
            lastMessage: last
              ? {
                  text: last.text,
                  senderType: last.senderType,
                  senderName: userRef(last.sentById)?.name ?? null,
                  sendState: last.sendState,
                  createdAt: last.createdAt,
                }
              : null,
            lastReplyFailed: lastOutbound?.sendState === "FAILED",
          };
        }),
        nextCursor: start + limit < rows.length ? (page.at(-1)?.id ?? null) : null,
      };
    }),

  getConversationSummary: (businessId) =>
    respond(() => {
      requireMember(businessId);
      const conversations = db.conversations.filter((c) => c.businessId === businessId);
      const statusCounts = { NEW: 0, ENGAGED: 0, FOLLOW_UP: 0, CONVERTED: 0, LOST: 0, OPTED_OUT: 0 } satisfies Record<LeadStatus, number>;
      for (const l of db.leads.filter((x) => x.businessId === businessId)) statusCounts[l.status] += 1;
      return {
        needsPerson: conversations.filter((c) => c.mode === "NEEDS_PERSON").length,
        personHandling: conversations.filter((c) => c.mode === "HUMAN").length,
        statusCounts,
        total: Object.values(statusCounts).reduce((a, b) => a + b, 0),
      };
    }),

  getConversation: (businessId, conversationId) =>
    respond(() => {
      const { user, can } = requireMember(businessId);
      const c = findConversation(businessId, conversationId);
      assertCanOpen(c, user.id, can);
      const timeline: TimelineItem[] = [
        ...db.messages.filter((m) => m.conversationId === c.id).map(serializeMessage),
        ...db.events
          .filter((e) => e.conversationId === c.id)
          .map((e) => ({ kind: "event" as const, id: e.id, createdAt: e.createdAt, type: e.type, actor: userRef(e.actorId), detail: e.detail })),
      ].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      return { ...serializeConversation(c), timeline };
    }),

  takeOver: (businessId, conversationId) =>
    respond(() => {
      const { user } = requireMember(businessId, "conversation:takeover");
      const c = findConversation(businessId, conversationId);
      if (c.mode === "HUMAN" && c.takenOverById === user.id) return serializeConversation(c);
      if (c.mode === "HUMAN" && c.takenOverById) {
        throw conflict(`${userRef(c.takenOverById)?.name ?? "A teammate"} is already handling this chat`);
      }
      c.mode = "HUMAN";
      c.takenOverById = user.id;
      c.modeChangedAt = nowIso();
      addEvent(c.id, "TAKEN_OVER", user.id);
      return serializeConversation(c);
    }),

  resume: (businessId, conversationId) =>
    respond(() => {
      const { user, role } = requireMember(businessId);
      const c = findConversation(businessId, conversationId);
      if (c.mode === "AUTO") return serializeConversation(c);
      assertHandlerOrOwner(c, user.id, role);
      c.mode = "AUTO";
      c.takenOverById = null;
      c.handoffReason = null;
      c.modeChangedAt = nowIso();
      addEvent(c.id, "RESUMED", user.id);
      return serializeConversation(c);
    }),

  handBack: (businessId, conversationId) =>
    respond(() => {
      const { user, role } = requireMember(businessId);
      const c = findConversation(businessId, conversationId);
      if (c.mode !== "HUMAN") throw conflict("Nobody is handling this chat");
      assertHandlerOrOwner(c, user.id, role);
      c.mode = "NEEDS_PERSON";
      c.takenOverById = null;
      c.modeChangedAt = nowIso();
      c.handoffReason = c.handoffReason ?? "Handed back by a teammate";
      addEvent(c.id, "HANDED_BACK", user.id);
      notifyStaff(db, businessId, c, "HANDED_BACK", user.id);
      return serializeConversation(c);
    }),

  closeConversation: (businessId, conversationId) =>
    respond(() => {
      const { user, role } = requireMember(businessId);
      const c = findConversation(businessId, conversationId);
      if (c.mode === "HUMAN") assertHandlerOrOwner(c, user.id, role);
      if (!c.closedAt) addEvent(c.id, "CLOSED", user.id);
      c.closedAt = c.closedAt ?? nowIso();
      c.mode = "AUTO";
      c.takenOverById = null;
      c.handoffReason = null;
      return serializeConversation(c);
    }),

  reopenConversation: (businessId, conversationId) =>
    respond(() => {
      const { user } = requireMember(businessId);
      const c = findConversation(businessId, conversationId);
      if (c.closedAt) addEvent(c.id, "REOPENED", user.id);
      c.closedAt = null;
      return serializeConversation(c);
    }),

  sendMessage: (businessId, conversationId, text) =>
    respond(() => {
      const { user } = requireMember(businessId);
      const body = text.trim();
      if (!body) throw badRequest("text: Write a message");
      if (body.length > 4000) throw badRequest("text: Messages can be at most 4000 characters");
      const c = findConversation(businessId, conversationId);
      if (c.mode !== "HUMAN") throw conflict("Take over the conversation before replying");
      if (c.takenOverById !== user.id) {
        throw conflict(`Only ${userRef(c.takenOverById)?.name ?? "the person handling it"} can reply while they're handling this chat`);
      }
      const lead = leadOf(c);
      if (lead.status === "OPTED_OUT") throw conflict("This customer has opted out of messages");
      const message: MessageRow = {
        id: newId("msg"),
        businessId,
        conversationId,
        direction: "OUTBOUND",
        senderType: "USER",
        sentById: user.id,
        text: body,
        messageType: "text",
        sendState: "PENDING",
        error: null,
        createdAt: nowIso(),
      };
      db.messages.push(message);
      touch(c);
      if (lead.status === "NEW") {
        lead.status = "ENGAGED";
        lead.statusSetById = user.id;
        lead.statusSetAt = nowIso();
        lead.statusSetByAutomation = false;
      }
      settle(message.id);
      return serializeMessage(message);
    }),

  retryMessage: (businessId, conversationId, messageId) =>
    respond(() => {
      requireMember(businessId);
      const c = findConversation(businessId, conversationId);
      const m = db.messages.find((x) => x.id === messageId && x.conversationId === c.id && x.direction === "OUTBOUND");
      if (!m) throw notFound("Message not found");
      if (m.sendState !== "FAILED") throw conflict("Only failed messages can be retried");
      m.sendState = "PENDING";
      m.error = null;
      settle(m.id);
      return { id: m.id, sendState: "PENDING" as const };
    }),

  // Leads ------------------------------------------------------------------------
  updateLead: (businessId, leadId, input) =>
    respond(() => {
      const { user } = requireMember(businessId);
      const lead = findLead(businessId, leadId);
      if (input.name && input.name.trim().length > 120) throw badRequest("name: Name can be at most 120 characters");
      if (input.source && input.source.trim().length > 120) throw badRequest("source: Source can be at most 120 characters");
      if (input.notes && input.notes.length > 5000) throw badRequest("notes: Notes can be at most 5000 characters");
      if (input.assigneeId && !db.memberships.some((m) => m.businessId === businessId && m.userId === input.assigneeId)) {
        throw badRequest("assigneeId: that person is not a member of this business");
      }
      const nextStatus = input.status ?? lead.status;
      const nextAssignee = input.assigneeId !== undefined ? input.assigneeId : lead.assigneeId;
      const nextDue = input.followUpDueAt !== undefined ? input.followUpDueAt : lead.followUpDueAt;
      if (nextStatus === "FOLLOW_UP" && (!nextAssignee || !nextDue)) {
        throw badRequest("A follow-up needs an assigned person and a due date");
      }

      const before = { status: lead.status, assigneeId: lead.assigneeId };
      const statusChanged = input.status !== undefined && input.status !== lead.status;
      if (input.name !== undefined) lead.name = input.name?.trim() || null;
      if (input.source !== undefined) lead.source = input.source?.trim() || null;
      if (input.notes !== undefined) lead.notes = input.notes;
      if (input.assigneeId !== undefined) lead.assigneeId = input.assigneeId;
      if (input.followUpDueAt !== undefined) lead.followUpDueAt = input.followUpDueAt;
      if (statusChanged) {
        lead.status = input.status!;
        lead.statusSetById = user.id;
        lead.statusSetAt = nowIso();
        lead.statusSetByAutomation = false;
        // Leaving Follow-up clears the due date.
        if (input.status !== "FOLLOW_UP" && input.followUpDueAt === undefined) lead.followUpDueAt = null;
        if (lead.status === "CONVERTED" || lead.status === "LOST" || lead.status === "OPTED_OUT") {
          cancelScheduledFor(db, lead.id, lead.status === "OPTED_OUT" ? "OPTED_OUT" : lead.status);
        }
        if (lead.status === "OPTED_OUT") setOptIn(db, lead.id, "OPTED_OUT", "Marked by the team");
      }

      const c = db.conversations.find((x) => x.leadId === lead.id);
      if (c) {
        if (statusChanged) addEvent(c.id, "STATUS_CHANGED", user.id, `${before.status} -> ${lead.status}`);
        if (input.assigneeId !== undefined && input.assigneeId !== before.assigneeId) {
          addEvent(c.id, "ASSIGNED", user.id, userRef(lead.assigneeId)?.name ?? "Unassigned");
        }
      }
      return serializeLead(lead);
    }),

  deleteLead: (businessId, leadId) =>
    respond(() => {
      requireMember(businessId, "lead:delete");
      const lead = findLead(businessId, leadId);
      const conversationIds = db.conversations.filter((c) => c.leadId === lead.id).map((c) => c.id);
      db.leads = db.leads.filter((l) => l.id !== lead.id);
      db.conversations = db.conversations.filter((c) => c.leadId !== lead.id);
      db.messages = db.messages.filter((m) => !conversationIds.includes(m.conversationId));
      db.events = db.events.filter((e) => !conversationIds.includes(e.conversationId));
      db.replyLogs = db.replyLogs.filter((r) => !conversationIds.includes(r.conversationId));
    }),

  listFollowUps: (businessId, { assignee }) =>
    respond(() => {
      const { user } = requireMember(businessId);
      const items = db.leads
        .filter((l) => l.businessId === businessId && l.status === "FOLLOW_UP")
        .filter((l) => (assignee === "me" ? l.assigneeId === user.id : assignee ? l.assigneeId === assignee : true))
        .sort((a, b) => (a.followUpDueAt ?? "9999").localeCompare(b.followUpDueAt ?? "9999"))
        .map((l) => ({ ...serializeLead(l), conversationId: db.conversations.find((c) => c.leadId === l.id)?.id ?? null }));
      return { items };
    }),

  exportLeadsCsv: (businessId, q) =>
    respond(() => {
      requireMember(businessId);
      const leads = db.leads
        .filter((l) => l.businessId === businessId)
        .filter((l) => (q.ids?.length ? q.ids.includes(l.id) : true))
        .filter((l) => (q.status ? l.status === q.status : true))
        .sort((a, b) => a.firstContactAt.localeCompare(b.firstContactAt));
      const rows: string[][] = [
        ["Name", "WhatsApp name", "Phone", "Status", "Assignee", "Follow-up due", "Courses asked about", "Source", "First contact", "Last message", "Notes"],
      ];
      for (const l of leads) {
        rows.push([
          l.name ?? "", l.profileName ?? "", l.phone ?? "", l.status, userRef(l.assigneeId)?.name ?? "",
          l.followUpDueAt ?? "", l.interests.join("; "), l.source ?? "", l.firstContactAt, l.lastMessageAt ?? "", l.notes ?? "",
        ]);
      }
      if (q.includeMessages) {
        const ids = db.conversations.filter((c) => leads.some((l) => l.id === c.leadId)).map((c) => c.id);
        rows.push([], ["Lead", "Phone", "Time", "Direction", "Sender", "Text", "Send state"]);
        for (const m of db.messages.filter((x) => ids.includes(x.conversationId)).sort((a, b) => a.createdAt.localeCompare(b.createdAt))) {
          const lead = leadOf(db.conversations.find((c) => c.id === m.conversationId)!);
          rows.push([lead.name ?? "", lead.phone ?? "", m.createdAt, m.direction, m.senderType, m.text, m.sendState]);
        }
      }
      return String.fromCharCode(0xfeff) + rows.map((r) => r.map(csvCell).join(",")).join("\r\n");
    }),

  exportChatCsv: (businessId, leadId) =>
    respond(() => {
      requireMember(businessId);
      const lead = findLead(businessId, leadId);
      const conversation = db.conversations.find((c) => c.leadId === lead.id);
      const fmt = new Intl.DateTimeFormat("en-CA", {
        timeZone: settingsFor(businessId).timezone, year: "numeric", month: "2-digit", day: "2-digit",
        hour: "2-digit", minute: "2-digit", hourCycle: "h23",
      });
      const customer = lead.name ?? lead.profileName ?? lead.phone ?? "Customer";
      const label = { RECEIVED: "Received", PENDING: "Sending", SENT: "Sent", FAILED: "Not sent" } as const;
      const rows: string[][] = [["Customer", "Phone", "Time", "From", "Sender", "Message", "Status"]];
      for (const m of db.messages
        .filter((x) => x.conversationId === conversation?.id)
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt))) {
        const [from, sender] =
          m.senderType === "CUSTOMER" ? ["Customer", customer]
          : m.senderType === "AUTOMATION" ? ["Auto-reply", "Auto-reply"]
          : ["Team", userRef(m.sentById)?.name ?? "Sent from the WhatsApp phone"];
        rows.push([customer, lead.phone ?? "", fmt.format(new Date(m.createdAt)).replace(", ", " "), from, sender, m.text, label[m.sendState]]);
      }
      return String.fromCharCode(0xfeff) + rows.map((r) => r.map(csvCell).join(",")).join("\r\n");
    }),

  // Members ----------------------------------------------------------------------
  listMembers: (businessId) =>
    respond(() => {
      requireMember(businessId);
      const items: Member[] = db.memberships
        .filter((m) => m.businessId === businessId)
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
        .map((m) => serializeMember(m));
      return { items };
    }),

  // Reply library & settings -----------------------------------------------------
  listReplies: (businessId) =>
    respond(() => {
      requireMember(businessId);
      const items = db.replies
        .filter((r) => r.businessId === businessId)
        .sort((a, b) => a.menuOrder - b.menuOrder || a.title.localeCompare(b.title))
        .map(serializeReply);
      return { items };
    }),

  createReply: (businessId, input) =>
    respond(() => {
      requireMember(businessId, "replies:edit");
      const valid = validateReply(input, false);
      assertKeywordsFree(businessId, valid.keywords!);
      const maxOrder = Math.max(0, ...db.replies.filter((r) => r.businessId === businessId).map((r) => r.menuOrder));
      const row = {
        id: newId("rep"),
        businessId,
        title: valid.title!,
        body: valid.body!,
        menuLabel: valid.menuLabel!,
        menuOrder: valid.menuOrder ?? maxOrder + 1,
        priority: valid.priority ?? 0,
        active: valid.active ?? true,
        keywords: valid.keywords!,
        updatedAt: nowIso(),
      };
      db.replies.push(row);
      return serializeReply(row);
    }),

  updateReply: (businessId, replyId, input) =>
    respond(() => {
      requireMember(businessId, "replies:edit");
      const row = db.replies.find((r) => r.id === replyId && r.businessId === businessId);
      if (!row) throw notFound("Reply not found");
      const valid = validateReply(input, true);
      if (valid.keywords) assertKeywordsFree(businessId, valid.keywords, row.id);
      Object.assign(row, Object.fromEntries(Object.entries(valid).filter(([, v]) => v !== undefined)), { updatedAt: nowIso() });
      return serializeReply(row);
    }),

  deleteReply: (businessId, replyId) =>
    respond(() => {
      requireMember(businessId, "replies:edit");
      const row = db.replies.find((r) => r.id === replyId && r.businessId === businessId);
      if (!row) throw notFound("Reply not found");
      db.replies = db.replies.filter((r) => r.id !== row.id);
    }),

  setReplyOrder: (businessId, order) =>
    respond(() => {
      requireMember(businessId, "replies:edit");
      const owned = db.replies.filter((r) => r.businessId === businessId && order.includes(r.id));
      if (owned.length !== new Set(order).size) throw badRequest("order: contains replies that don't belong to this business");
      order.forEach((id, i) => {
        db.replies.find((r) => r.id === id)!.menuOrder = i + 1;
      });
    }),

  testReply: (businessId, text) =>
    respond(() => {
      requireMember(businessId);
      if (!text.trim()) throw badRequest("text: Type a message to test");
      const settings = settingsFor(businessId);
      const lib = library(businessId);
      const decision = decide(text, lib, settings, { menuSentRecently: false, recentlySentReplyIds: new Set() });
      const byId = new Map(db.replies.map((r) => [r.id, r]));
      const messages =
        decision.type === "replies"
          ? decision.matches.map((m) => ({ replyId: m.replyId, title: byId.get(m.replyId)?.title, matchedKeyword: m.keyword, text: byId.get(m.replyId)?.body ?? "" }))
          : decision.type === "menu"
            ? [{ text: buildMenuText(settings.welcomeMenuIntro, lib) }]
            : decision.type === "handoff"
              ? [{ text: settings.handoffMessage }]
              : [];
      return { outcome: decision.type, reason: "reason" in decision ? decision.reason : null, messages };
    }),

  getSettings: (businessId) =>
    respond(() => {
      requireMember(businessId);
      return settingsFor(businessId);
    }),

  updateSettings: (businessId, input: UpdateSettingsInput) =>
    respond(() => {
      requireMember(businessId, "settings:edit");
      const text = (key: keyof BusinessSettings, value: unknown) => {
        if (value !== undefined && (typeof value !== "string" || !value.trim() || value.length > 1000)) {
          throw badRequest(`${key}: Write a message (1000 characters max)`);
        }
      };
      text("welcomeMenuIntro", input.welcomeMenuIntro);
      text("handoffMessage", input.handoffMessage);
      text("afterHoursMessage", input.afterHoursMessage);
      const range = (key: keyof BusinessSettings, value: number | undefined, min: number, max: number) => {
        if (value !== undefined && (!Number.isInteger(value) || value < min || value > max)) {
          throw badRequest(`${key}: Use a whole number from ${min} to ${max}`);
        }
      };
      range("replyCooldownMinutes", input.replyCooldownMinutes, 0, 7 * 24 * 60);
      range("groupingDelaySeconds", input.groupingDelaySeconds, 0, 60);
      range("maxRepliesPerMessage", input.maxRepliesPerMessage, 1, 5);
      range("messageRetentionDays", input.messageRetentionDays, 7, 3650);
      for (const [day, hours] of Object.entries(input.businessHours ?? {})) {
        if (hours && (!/^([01]\d|2[0-3]):[0-5]\d$/.test(hours.open) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(hours.close))) {
          throw badRequest(`businessHours.${day}: Use HH:MM (24-hour)`);
        }
        if (hours && hours.open === hours.close) throw badRequest(`businessHours.${day}: open and close must differ`);
      }
      const settings = settingsFor(businessId);
      Object.assign(settings, Object.fromEntries(Object.entries(input).filter(([, v]) => v !== undefined)), { updatedAt: nowIso() });
      return settings;
    }),

  // WhatsApp connection ------------------------------------------------------------
  getWhatsApp: (businessId) =>
    respond(() => {
      requireMember(businessId);
      const c = db.connections.find((x) => x.businessId === businessId)!;
      const business = db.businesses.find((b) => b.id === businessId);
      return {
        status: c.status,
        phone: c.phone,
        connectedAt: c.connectedAt,
        lastError: c.lastError,
        qr: c.status === "WAITING_QR" ? fakeQr() : null,
        pairingCode: c.status === "WAITING_QR" ? (pairingCodes.get(businessId) ?? null) : null,
        profileName: c.status === "CONNECTED" ? (business?.name ?? null) : null,
        profilePhotoUrl: null,
      };
    }),

  whatsAppAction: (businessId, action) =>
    respond(() => {
      requireMember(businessId, "connection:manage");
      const c = db.connections.find((x) => x.businessId === businessId)!;
      if (action === "disconnect") {
        Object.assign(c, { status: "DISCONNECTED", connectedAt: null, lastError: null });
        return;
      }
      c.status = "CONNECTING";
      c.lastError = null;
      // connect: show a QR to scan (the dev panel can "scan" it); reconnect: reuse the paired session.
      setTimeout(() => {
        if (c.status !== "CONNECTING") return;
        if (action === "reconnect" && c.phone) Object.assign(c, { status: "CONNECTED", connectedAt: nowIso() });
        else c.status = "WAITING_QR";
      }, 1200);
    }),

  pairWhatsApp: (businessId, phone) =>
    respond(() => {
      requireMember(businessId, "connection:manage");
      const digits = phone.replace(/\D/g, "");
      if (digits.length < 8 || digits.length > 15 || digits.startsWith("0")) {
        throw badRequest("Enter the number with its country code, like +234 801 234 5678");
      }
      const c = db.connections.find((x) => x.businessId === businessId)!;
      if (c.status === "CONNECTED") throw conflict("A WhatsApp number is already linked. Unlink it first.");
      pairingCodes.delete(businessId);
      c.status = "CONNECTING";
      c.lastError = null;
      setTimeout(() => {
        if (c.status !== "CONNECTING") return;
        c.status = "WAITING_QR";
        pairingCodes.set(businessId, "K7Q2M9XP");
      }, 1500);
    }),

  // Stats --------------------------------------------------------------------------
  getStats: (businessId, period) =>
    respond((): Stats => {
      requireMember(businessId);
      const since = periodStart(period);
      const inPeriod = (iso: string) => new Date(iso).getTime() >= since;
      const leads = db.leads.filter((l) => l.businessId === businessId);
      const messages = db.messages.filter((m) => m.businessId === businessId && inPeriod(m.createdAt));
      const logs = db.replyLogs.filter((r) => r.businessId === businessId && inPeriod(r.createdAt));
      const byStatus: Partial<Record<LeadStatus, number>> = {};
      for (const l of leads) byStatus[l.status] = (byStatus[l.status] ?? 0) + 1;
      const counts = new Map<string, number>();
      for (const log of logs.filter((r) => r.kind === "REPLY" && r.replyId)) counts.set(log.replyId!, (counts.get(log.replyId!) ?? 0) + 1);
      const c = db.connections.find((x) => x.businessId === businessId)!;
      return {
        period,
        since: new Date(since).toISOString(),
        leads: { byStatus, newInPeriod: leads.filter((l) => inPeriod(l.firstContactAt)).length },
        needsPerson: db.conversations.filter((x) => x.businessId === businessId && x.mode === "NEEDS_PERSON").length,
        connection: { status: c.status, phone: c.phone, lastError: c.lastError },
        messages: {
          inbound: messages.filter((m) => m.direction === "INBOUND").length,
          automatedSent: messages.filter((m) => m.senderType === "AUTOMATION" && m.sendState === "SENT").length,
          staffSent: messages.filter((m) => m.senderType === "USER" && m.sendState === "SENT").length,
          failed: messages.filter((m) => m.direction === "OUTBOUND" && m.sendState === "FAILED").length,
        },
        automation: {
          repliesSent: logs.filter((r) => r.kind === "REPLY").length,
          menusSent: logs.filter((r) => r.kind === "MENU").length,
          handoffs: logs.filter((r) => r.kind === "HANDOFF").length,
          afterHours: logs.filter((r) => r.kind === "AFTER_HOURS").length,
        },
        topReplies: [...counts.entries()]
          .sort((a, b) => b[1] - a[1])
          .slice(0, 10)
          .map(([replyId, count]) => ({ replyId, title: db.replies.find((r) => r.id === replyId)?.title ?? "(deleted reply)", count })),
      };
    }),

  listUnmatched: (businessId, limit = 50) =>
    respond(() => {
      requireMember(businessId);
      const items = db.replyLogs
        .filter((r) => r.businessId === businessId && r.unmatched && r.messageId)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .slice(0, limit)
        .flatMap((r) => {
          const message = db.messages.find((m) => m.id === r.messageId);
          const conversation = db.conversations.find((c) => c.id === r.conversationId);
          if (!message || !conversation || (r.kind !== "MENU" && r.kind !== "HANDOFF")) return [];
          const lead = leadOf(conversation);
          return [{
            id: r.id,
            outcome: r.kind,
            text: message.text,
            receivedAt: message.createdAt,
            conversationId: conversation.id,
            leadName: lead.name ?? lead.profileName ?? lead.phone,
          }];
        });
      return { items };
    }),
};

// ---------------------------------------------------------------------------
// Dev-only controls (used by the mock dev panel, never by product screens)
// ---------------------------------------------------------------------------

export const mockControls = {
  /** The reset link a real email would carry (mock mode shows it on screen). */
  resetTokenFor(email: string): string | null {
    const row = db.resetTokens.filter((t) => t.email.toLowerCase() === email.toLowerCase()).at(-1);
    return row?.token ?? null;
  },
  users: () => db.users.map((u) => ({ id: u.id, name: u.name, email: u.email })),
  getCurrentUserId: () => signedInUserId(),
  setCurrentUser(userId: string | null) {
    setSignedInUser(userId);
  },
  reset() {
    db = buildSeed();
  },
  conversationsFor(businessId: string) {
    return db.conversations
      .filter((c) => c.businessId === businessId)
      .map((c) => {
        const lead = leadOf(c);
        return { id: c.id, label: lead.name ?? lead.profileName ?? lead.phone ?? c.id };
      });
  },
  /** The pending QR gets "scanned": the number is now linked. */
  scanQr(businessId: string): boolean {
    const c = db.connections.find((x) => x.businessId === businessId);
    if (!c || c.status !== "WAITING_QR") return false;
    Object.assign(c, { status: "CONNECTED", phone: c.phone ?? "2348090000000", connectedAt: nowIso(), lastError: null });
    return true;
  },
  /**
   * Simulates the worker: store the customer's message, wait the grouping
   * delay, then decide with the same matcher as the backend (keyword reply,
   * menu, hand-off or opt-out) unless a person has the chat or auto-reply is off.
   */
  simulateInbound(businessId: string, conversationId: string, text: string) {
    const c = db.conversations.find((x) => x.id === conversationId && x.businessId === businessId);
    if (!c || !text.trim()) return;
    const inbound: MessageRow = {
      id: newId("msg"),
      businessId,
      conversationId,
      direction: "INBOUND",
      senderType: "CUSTOMER",
      sentById: null,
      text: text.trim(),
      messageType: "text",
      sendState: "RECEIVED",
      error: null,
      createdAt: nowIso(),
    };
    db.messages.push(inbound);
    touch(c);
    const lead = leadOf(c);
    // A reply cancels any scheduled follow-up (PRD: auto-cancel on reply).
    cancelScheduledFor(db, lead.id, "REPLIED");
    const settings = settingsFor(businessId);
    if (lead.status === "OPTED_OUT" || c.mode !== "AUTO" || !settings.autoReplyEnabled) return;

    setTimeout(() => {
      if (c.mode !== "AUTO") return;
      const cooldownStart = Date.now() - settings.replyCooldownMinutes * 60_000;
      const recent = db.replyLogs.filter((r) => r.conversationId === c.id && new Date(r.createdAt).getTime() >= cooldownStart);
      const lib = library(businessId);
      const decision = decide(text, lib, settings, {
        menuSentRecently: recent.some((r) => r.kind === "MENU"),
        recentlySentReplyIds: new Set(recent.filter((r) => r.kind === "REPLY" && r.replyId).map((r) => r.replyId!)),
      });
      const sendAuto = (body: string) => {
        const m: MessageRow = { ...inbound, id: newId("msg"), direction: "OUTBOUND", senderType: "AUTOMATION", text: body, sendState: "PENDING", createdAt: nowIso() };
        db.messages.push(m);
        touch(c);
        settle(m.id, 600);
      };
      const log = (kind: MockDb["replyLogs"][number]["kind"], replyId: string | null, unmatched: boolean) =>
        db.replyLogs.push({ id: newId("log"), businessId, conversationId: c.id, messageId: inbound.id, kind, replyId, unmatched, createdAt: nowIso() });

      if (decision.type === "opt_out") {
        lead.status = "OPTED_OUT";
        lead.statusSetByAutomation = true;
        lead.statusSetById = null;
        lead.statusSetAt = nowIso();
        addEvent(c.id, "OPTED_OUT", null, `Sent "${decision.keyword}"`);
        setOptIn(db, lead.id, "OPTED_OUT", `Sent "${decision.keyword}"`);
        cancelScheduledFor(db, lead.id, "OPTED_OUT");
      } else if (decision.type === "handoff") {
        sendAuto(settings.handoffMessage);
        c.mode = "NEEDS_PERSON";
        c.handoffReason = decision.reason;
        c.modeChangedAt = nowIso();
        addEvent(c.id, "HANDOFF_REQUESTED", null, decision.reason);
        notifyStaff(db, businessId, c, "NEEDS_PERSON", null);
        log("HANDOFF", null, !decision.keyword);
      } else if (decision.type === "replies") {
        for (const match of decision.matches) {
          const reply = db.replies.find((r) => r.id === match.replyId)!;
          sendAuto(reply.body);
          log("REPLY", reply.id, false);
          if (!lead.interests.includes(reply.title)) lead.interests.push(reply.title);
        }
      } else if (decision.type === "menu") {
        sendAuto(buildMenuText(settings.welcomeMenuIntro, lib));
        log("MENU", null, !decision.greeting);
      }
    }, Math.min(settings.groupingDelaySeconds, 2) * 600 + 400);
  },
};
