import type { ApiClient, LeadListQuery, Page, UpdateLeadInput } from "../contract";
import { ApiError } from "../errors";
import type {
  BusinessContext,
  Conversation,
  ConversationSummary,
  HandoffEvent,
  HandoffReason,
  Lead,
  LeadListItem,
  Message,
  Role,
  UserSummary,
} from "../types";
import { CARD_TONE_PRIORITY, getCardTone } from "@/lib/domain/card-tone";
import { isOutcomeStatus } from "@/lib/domain/lead-status";
import { MAX_LEAD_NAME_LENGTH, MAX_MESSAGE_LENGTH, MAX_NOTES_LENGTH } from "@/lib/domain/limits";
import { validateBusinessContext } from "@/features/ai-settings/validate-context";
import { buildSeed, USERS, type MockDb } from "./seed";

/**
 * In-memory implementation of ApiClient. It deliberately behaves like the real
 * backend should: it enforces tenant membership, returns 404 for other
 * tenants' records, validates input, and updates delivery states asynchronously.
 */

const DEFAULT_PAGE_SIZE = 24;

let db: MockDb = buildSeed();

/**
 * Mock sign-in state. Kept in localStorage so a reload keeps you signed in or
 * out (the rest of the mock data still resets on reload). Missing key = Amara.
 */
const MOCK_USER_KEY = "aba.mockUserId";
/** Users created by signing in with an unknown email; re-added after each reload. */
const MOCK_EXTRA_USERS_KEY = "aba.mockExtraUsers";
let currentUserId: string | null | undefined; // undefined = not read from storage yet

function readStorage(key: string): string | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage.getItem(key);
  } catch {
    return null; // Storage blocked: fall back to defaults.
  }
}

function extraUsers(): MockDb["users"] {
  try {
    return JSON.parse(readStorage(MOCK_EXTRA_USERS_KEY) ?? "[]") as MockDb["users"];
  } catch {
    return [];
  }
}

function addExtraUsers() {
  for (const user of extraUsers()) {
    if (!db.users.some((u) => u.id === user.id)) db.users.push(user);
  }
}

function signedInUserId(): string | null {
  if (currentUserId === undefined) {
    addExtraUsers();
    const stored = readStorage(MOCK_USER_KEY);
    currentUserId = stored === null ? USERS.amara.id : stored || null;
  }
  return currentUserId;
}

function setSignedInUser(userId: string | null) {
  currentUserId = userId;
  try {
    window.localStorage.setItem(MOCK_USER_KEY, userId ?? "");
  } catch {
    // Storage blocked: the state only lasts until reload.
  }
}

/** The link "emailed" by the last requestSignInLink call. */
let pendingSignIn: { email: string; callbackPath: string } | null = null;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface MockSettings {
  /** Base latency in ms; each response adds up to 50% jitter. */
  latencyMs: number;
  /** The next API call rejects with a 500. */
  failNextRequest: boolean;
  /** The next outbound message ends up FAILED instead of SENT. */
  failNextSend: boolean;
}

export const mockSettings: MockSettings = {
  latencyMs: 350,
  failNextRequest: false,
  failNextSend: false,
};

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const clone = <T>(value: T): T => structuredClone(value);
const nowIso = () => new Date().toISOString();
const id = (prefix: string) => `${prefix}_${Math.random().toString(36).slice(2, 10)}`;

async function respond<T>(produce: () => T): Promise<T> {
  const jitter = Math.random() * mockSettings.latencyMs * 0.5;
  await new Promise((resolve) => setTimeout(resolve, mockSettings.latencyMs + jitter));
  if (mockSettings.failNextRequest) {
    mockSettings.failNextRequest = false;
    throw new ApiError(500, "SERVER_ERROR", "Simulated server failure");
  }
  return clone(produce());
}

function currentUser(): UserSummary {
  const user = db.users.find((u) => u.id === signedInUserId());
  if (!user) throw new ApiError(401, "UNAUTHENTICATED", "Not signed in");
  return { id: user.id, name: user.name };
}

/** Mirrors the server-side tenant guard: every call must be a member of the business. */
function requireMembership(businessId: string): Role {
  const me = currentUser();
  const membership = db.memberships.find(
    (m) => m.userId === me.id && m.businessId === businessId,
  );
  if (!membership) throw new ApiError(403, "FORBIDDEN", "Not a member of this workspace");
  return membership.role;
}

function findConversation(businessId: string, conversationId: string): Conversation {
  const conversation = db.conversations.find(
    (c) => c.id === conversationId && c.businessId === businessId,
  );
  // Same response whether it doesn't exist or belongs to another tenant.
  if (!conversation) throw new ApiError(404, "NOT_FOUND", "Conversation not found");
  return conversation;
}

function findLead(businessId: string, leadId: string): Lead {
  const lead = db.leads.find((l) => l.id === leadId && l.businessId === businessId);
  if (!lead) throw new ApiError(404, "NOT_FOUND", "Lead not found");
  return lead;
}

function conversationMessages(conversationId: string): Message[] {
  return db.messages
    .filter((m) => m.conversationId === conversationId)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

function summarize(conversation: Conversation): ConversationSummary {
  const last = conversationMessages(conversation.id).at(-1);
  return {
    ...conversation,
    lastMessage: last
      ? {
          body: last.body,
          direction: last.direction,
          author: last.author,
          deliveryState: last.deliveryState,
          createdAt: last.createdAt,
        }
      : null,
  };
}

function lastActivity(item: LeadListItem): string {
  return item.conversation?.lastMessage?.createdAt ?? item.lead.updatedAt;
}

function recordEvent(
  conversation: Conversation,
  action: HandoffEvent["action"],
  actor: UserSummary | null,
  reason: HandoffReason | null,
) {
  db.handoffEvents.push({
    id: id("hof"),
    businessId: conversation.businessId,
    conversationId: conversation.id,
    action,
    actor,
    reason,
    createdAt: nowIso(),
  });
}

function touchLead(leadId: string) {
  const lead = db.leads.find((l) => l.id === leadId);
  if (lead) lead.updatedAt = nowIso();
}

/** Simulates the worker acknowledging (or failing) an outbound send. */
function settleDelivery(messageId: string, delayMs = 900) {
  const shouldFail = mockSettings.failNextSend;
  mockSettings.failNextSend = false;
  setTimeout(() => {
    const message = db.messages.find((m) => m.id === messageId);
    if (!message || message.deliveryState !== "QUEUED") return;
    if (shouldFail) {
      message.deliveryState = "FAILED";
      message.failureReason = "WhatsApp didn't accept the message. Check the connection and retry.";
    } else {
      message.deliveryState = "SENT";
      message.failureReason = null;
    }
  }, delayMs);
}

const sentClientIds = new Map<string, string>();

function paginate<T>(items: T[], query: LeadListQuery): Page<T> {
  const offset = query.cursor ? Number.parseInt(query.cursor, 10) || 0 : 0;
  const limit = query.limit ?? DEFAULT_PAGE_SIZE;
  const nextOffset = offset + limit;
  return {
    items: items.slice(offset, nextOffset),
    nextCursor: nextOffset < items.length ? String(nextOffset) : null,
  };
}

// ---------------------------------------------------------------------------
// ApiClient implementation
// ---------------------------------------------------------------------------

export const mockClient: ApiClient = {
  requestSignInLink: ({ email, callbackPath }) =>
    respond(() => {
      const normalized = email.trim().toLowerCase();
      if (!EMAIL_PATTERN.test(normalized)) {
        throw new ApiError(422, "VALIDATION_FAILED", "Enter a valid email address.", {
          email: "Enter a valid email address, like name@business.com.",
        });
      }
      // Like Auth.js: same response whether or not the email has an account.
      pendingSignIn = { email: normalized, callbackPath };
    }),

  signOut: () =>
    respond(() => {
      setSignedInUser(null);
    }),

  getSession: () =>
    respond(() => {
      const user = db.users.find((u) => u.id === signedInUserId());
      if (!user) throw new ApiError(401, "UNAUTHENTICATED", "Not signed in");
      return {
        user,
        memberships: db.memberships
          .filter((m) => m.userId === user.id)
          .map((m) => ({
            businessId: m.businessId,
            businessName: db.businesses.find((b) => b.id === m.businessId)?.name ?? "Unknown",
            role: m.role,
          })),
      };
    }),

  listMembers: (businessId) =>
    respond(() => {
      requireMembership(businessId);
      return db.memberships
        .filter((m) => m.businessId === businessId)
        .map((m) => {
          const user = db.users.find((u) => u.id === m.userId);
          return { id: m.userId, name: user?.name ?? "Unknown", role: m.role };
        })
        .sort((a, b) => a.name.localeCompare(b.name));
    }),

  listLeads: (businessId, query: LeadListQuery) =>
    respond((): Page<LeadListItem> => {
      requireMembership(businessId);
      const me = currentUser();
      const search = query.search?.trim().toLowerCase() ?? "";
      const searchDigits = search.replace(/\D/g, "");

      let items: LeadListItem[] = db.leads
        .filter((lead) => lead.businessId === businessId)
        .map((lead) => {
          const conversation = db.conversations.find((c) => c.leadId === lead.id);
          return { lead, conversation: conversation ? summarize(conversation) : null };
        });

      if (query.statuses?.length) {
        const statuses = query.statuses;
        items = items.filter((i) => statuses.includes(i.lead.status));
      }
      if (query.assignee === "me") {
        items = items.filter((i) => i.lead.assignedUser?.id === me.id);
      } else if (query.assignee === "unassigned") {
        items = items.filter((i) => i.lead.assignedUser === null);
      } else if (query.assignee) {
        items = items.filter((i) => i.lead.assignedUser?.id === query.assignee);
      }
      if (query.attention === "needs_human") {
        items = items.filter((i) => getCardTone(i.lead, i.conversation) === "needs_human");
      }
      if (query.activityFrom) {
        const from = query.activityFrom;
        items = items.filter((i) => lastActivity(i) >= from);
      }
      if (query.activityTo) {
        const to = query.activityTo;
        items = items.filter((i) => lastActivity(i) < to);
      }
      if (search) {
        items = items.filter(
          (i) =>
            i.lead.name?.toLowerCase().includes(search) ||
            (searchDigits.length >= 3 && i.lead.waIdentifier.includes(searchDigits)),
        );
      }

      if (query.followUp === "queue") {
        // ASSUMPTION L4: due date set, not an outcome status, soonest first.
        items = items
          .filter((i) => i.lead.followUpDueAt !== null && !isOutcomeStatus(i.lead.status))
          .sort((a, b) => a.lead.followUpDueAt!.localeCompare(b.lead.followUpDueAt!));
        return paginate(items, query);
      }

      // ASSUMPTION: default server ordering is "attention first", then most recent activity.
      items.sort((a, b) => {
        const tone =
          CARD_TONE_PRIORITY[getCardTone(a.lead, a.conversation)] -
          CARD_TONE_PRIORITY[getCardTone(b.lead, b.conversation)];
        return tone !== 0 ? tone : lastActivity(b).localeCompare(lastActivity(a));
      });

      return paginate(items, query);
    }),

  updateLead: (businessId, leadId, input: UpdateLeadInput) =>
    respond(() => {
      requireMembership(businessId);
      const me = currentUser();
      const lead = findLead(businessId, leadId);

      const next = {
        status: input.status ?? lead.status,
        assignedUserId:
          input.assignedUserId !== undefined ? input.assignedUserId : (lead.assignedUser?.id ?? null),
        followUpDueAt: input.followUpDueAt !== undefined ? input.followUpDueAt : lead.followUpDueAt,
        notes: input.notes !== undefined ? input.notes : lead.notes,
      };

      const fields: Record<string, string> = {};
      if (next.status === "FOLLOW_UP" && !next.assignedUserId) {
        fields.assignedUserId = "Follow-up leads need an assigned owner.";
      }
      if (next.status === "FOLLOW_UP" && !next.followUpDueAt) {
        fields.followUpDueAt = "Follow-up leads need a due date.";
      }
      if (input.name && input.name.trim().length > MAX_LEAD_NAME_LENGTH) {
        fields.name = `Name can be at most ${MAX_LEAD_NAME_LENGTH} characters.`;
      }
      if (next.notes && next.notes.length > MAX_NOTES_LENGTH) {
        fields.notes = `Notes can be at most ${MAX_NOTES_LENGTH} characters.`;
      }
      let assignee: UserSummary | null = null;
      if (next.assignedUserId) {
        const member = db.memberships.find(
          (m) => m.businessId === businessId && m.userId === next.assignedUserId,
        );
        const user = db.users.find((u) => u.id === next.assignedUserId);
        if (!member || !user) fields.assignedUserId = "That person isn't in this workspace.";
        else assignee = { id: user.id, name: user.name };
      }
      if (Object.keys(fields).length > 0) {
        throw new ApiError(422, "VALIDATION_FAILED", "Some fields need attention.", fields);
      }

      if (next.status !== lead.status) {
        lead.statusChangedBy = me;
        lead.statusChangedAt = nowIso();
      }
      lead.status = next.status;
      lead.assignedUser = assignee;
      lead.followUpDueAt = next.followUpDueAt;
      lead.notes = next.notes?.trim() ? next.notes : null;
      if (input.name !== undefined) lead.name = input.name?.trim() || null;
      lead.updatedAt = nowIso();
      return lead;
    }),

  getConversation: (businessId, conversationId) =>
    respond(() => {
      requireMembership(businessId);
      const conversation = findConversation(businessId, conversationId);
      return { conversation, lead: findLead(businessId, conversation.leadId) };
    }),

  listMessages: (businessId, conversationId) =>
    respond(() => {
      requireMembership(businessId);
      findConversation(businessId, conversationId);
      return conversationMessages(conversationId);
    }),

  listHandoffEvents: (businessId, conversationId) =>
    respond(() => {
      requireMembership(businessId);
      findConversation(businessId, conversationId);
      return db.handoffEvents
        .filter((e) => e.conversationId === conversationId)
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    }),

  takeOverConversation: (businessId, conversationId) =>
    respond(() => {
      requireMembership(businessId);
      const me = currentUser();
      const conversation = findConversation(businessId, conversationId);
      if (conversation.pausedBy?.id === me.id) return conversation;
      conversation.isAutomationPaused = true;
      conversation.pausedBy = me;
      conversation.pausedAt = nowIso();
      conversation.handoffReason = conversation.handoffReason ?? "MANUAL";
      recordEvent(conversation, "TAKEOVER", me, conversation.handoffReason);
      return conversation;
    }),

  resumeAutomation: (businessId, conversationId) =>
    respond(() => {
      requireMembership(businessId);
      const me = currentUser();
      const conversation = findConversation(businessId, conversationId);
      if (!conversation.isAutomationPaused) {
        throw new ApiError(409, "CONFLICT", "Automation is already running for this conversation.");
      }
      conversation.isAutomationPaused = false;
      conversation.pausedBy = null;
      conversation.pausedAt = null;
      conversation.handoffReason = null;
      conversation.lastResumedBy = me;
      conversation.lastResumedAt = nowIso();
      recordEvent(conversation, "RESUME", me, null);
      return conversation;
    }),

  sendMessage: (businessId, conversationId, input) =>
    respond(() => {
      requireMembership(businessId);
      const me = currentUser();
      const conversation = findConversation(businessId, conversationId);

      const existingId = sentClientIds.get(input.clientMessageId);
      const existing = existingId ? db.messages.find((m) => m.id === existingId) : undefined;
      if (existing) return existing; // idempotent replay

      if (!conversation.isAutomationPaused || conversation.pausedBy?.id !== me.id) {
        throw new ApiError(
          409,
          "CONFLICT",
          "Take over this conversation before sending a manual reply.",
        );
      }
      const body = input.body.trim();
      if (!body) {
        throw new ApiError(422, "VALIDATION_FAILED", "Message can't be empty.", {
          body: "Type a message before sending.",
        });
      }
      if (body.length > MAX_MESSAGE_LENGTH) {
        throw new ApiError(422, "VALIDATION_FAILED", "Message is too long.", {
          body: `WhatsApp messages can be at most ${MAX_MESSAGE_LENGTH} characters.`,
        });
      }

      const message: Message = {
        id: id("msg"),
        businessId,
        conversationId,
        direction: "OUTBOUND",
        author: "HUMAN",
        sentBy: me,
        body,
        deliveryState: "QUEUED",
        failureReason: null,
        createdAt: nowIso(),
      };
      db.messages.push(message);
      sentClientIds.set(input.clientMessageId, message.id);
      touchLead(conversation.leadId);
      settleDelivery(message.id);
      return message;
    }),

  retryMessage: (businessId, conversationId, messageId) =>
    respond(() => {
      requireMembership(businessId);
      findConversation(businessId, conversationId);
      const message = db.messages.find(
        (m) => m.id === messageId && m.conversationId === conversationId,
      );
      if (!message) throw new ApiError(404, "NOT_FOUND", "Message not found");
      if (message.deliveryState !== "FAILED") {
        throw new ApiError(409, "CONFLICT", "Only failed messages can be retried.");
      }
      message.deliveryState = "QUEUED";
      message.failureReason = null;
      settleDelivery(message.id);
      return message;
    }),

  getBusinessContext: (businessId) =>
    respond(() => {
      requireMembership(businessId);
      const context = db.businessContexts.find((c) => c.businessId === businessId);
      if (!context) throw new ApiError(404, "NOT_FOUND", "No AI settings for this workspace");
      return context;
    }),

  updateBusinessContext: (businessId, input) =>
    respond(() => {
      const role = requireMembership(businessId);
      if (role !== "OWNER") throw new ApiError(403, "FORBIDDEN", "Only owners can change the AI settings.");
      const fields = validateBusinessContext(input);
      if (Object.keys(fields).length > 0) {
        throw new ApiError(422, "VALIDATION_FAILED", "Some fields need attention.", fields);
      }
      const index = db.businessContexts.findIndex((c) => c.businessId === businessId);
      const next: BusinessContext = {
        ...input,
        businessId,
        catalog: input.catalog.map((item) => ({ ...item, id: item.id || id("cat") })),
        faqs: input.faqs.map((faq) => ({ ...faq, id: faq.id || id("faq") })),
        handoffTopics: [...new Set(input.handoffTopics.map((t) => t.trim()).filter(Boolean))],
        updatedAt: nowIso(),
        updatedBy: currentUser(),
      };
      if (index === -1) db.businessContexts.push(next);
      else db.businessContexts[index] = next;
      return next;
    }),
};

// ---------------------------------------------------------------------------
// Dev-only controls (used by the mock dev panel, never by product screens)
// ---------------------------------------------------------------------------

const HANDOFF_PATTERNS: { pattern: RegExp; reason: HandoffReason }[] = [
  { pattern: /\b(pay|payment|transfer|deposit|refund|instal+ment|discount)\b/i, reason: "PAYMENT" },
  { pattern: /\b(reaction|allerg\w*|rash|itch\w*|complain\w*|burn\w*)\b/i, reason: "SENSITIVE_TOPIC" },
];

export const mockControls = {
  users: () => db.users.map((u) => ({ id: u.id, name: u.name })),
  getCurrentUserId: () => signedInUserId(),
  setCurrentUser(userId: string) {
    if (db.users.some((u) => u.id === userId)) setSignedInUser(userId);
  },
  /** The address the last sign-in link was "sent" to, if any. */
  pendingSignInEmail: () => pendingSignIn?.email ?? null,
  /**
   * Stands in for clicking the emailed link. An unknown email becomes a new
   * user with no workspace, as Auth.js would create one. Returns the path to
   * land on, or null when no link is pending.
   */
  openSignInLink(): string | null {
    if (!pendingSignIn) return null;
    const { email, callbackPath } = pendingSignIn;
    pendingSignIn = null;
    let user = db.users.find((u) => u.email.toLowerCase() === email);
    if (!user) {
      const local = email.split("@")[0] ?? "New user";
      const name = local.charAt(0).toUpperCase() + local.slice(1);
      user = { id: id("usr"), name, email };
      db.users.push(user);
      try {
        window.localStorage.setItem(MOCK_EXTRA_USERS_KEY, JSON.stringify([...extraUsers(), user]));
      } catch {
        // Storage blocked: the new user only lasts until reload.
      }
    }
    setSignedInUser(user.id);
    return callbackPath;
  },
  reset() {
    db = buildSeed();
    addExtraUsers();
    sentClientIds.clear();
  },
  conversationsFor(businessId: string) {
    return db.conversations
      .filter((c) => c.businessId === businessId)
      .map((c) => {
        const lead = db.leads.find((l) => l.id === c.leadId);
        return { id: c.id, label: lead?.name ?? lead?.waIdentifier ?? c.id };
      });
  },
  /**
   * Simulates the pipeline: inbound text → stored → worker either replies via
   * AI or hands off (pausing automation) when the text looks sensitive.
   */
  simulateInbound(businessId: string, conversationId: string, text: string) {
    const conversation = db.conversations.find(
      (c) => c.id === conversationId && c.businessId === businessId,
    );
    if (!conversation || !text.trim()) return;
    db.messages.push({
      id: id("msg"),
      businessId,
      conversationId,
      direction: "INBOUND",
      author: "CUSTOMER",
      sentBy: null,
      body: text.trim(),
      deliveryState: "RECEIVED",
      failureReason: null,
      createdAt: nowIso(),
    });
    const lead = db.leads.find((l) => l.id === conversation.leadId);
    if (lead) {
      if (lead.status === "NEW") lead.status = "ENGAGED";
      lead.updatedAt = nowIso();
    }
    if (conversation.isAutomationPaused) return; // paused: AI must stay silent (FR-10)

    setTimeout(() => {
      if (conversation.isAutomationPaused) return;
      // The owner's "always hand off" topics (AI settings) count too.
      const topics = db.businessContexts.find((c) => c.businessId === businessId)?.handoffTopics ?? [];
      const topicHit = topics.some((topic) => text.toLowerCase().includes(topic.toLowerCase()));
      const match =
        HANDOFF_PATTERNS.find((p) => p.pattern.test(text)) ??
        (topicHit ? { reason: "HANDOFF_RULE" as HandoffReason } : undefined);
      const replyId = id("msg");
      db.messages.push({
        id: replyId,
        businessId,
        conversationId,
        direction: "OUTBOUND",
        author: "AI",
        sentBy: null,
        body: match
          ? "Thanks for your message. A member of our team will confirm this for you shortly."
          : "Thanks for reaching out! Here's what I can share based on our business information. Is there anything else you'd like to know?",
        deliveryState: "QUEUED",
        failureReason: null,
        createdAt: nowIso(),
      });
      settleDelivery(replyId, 600);
      if (match) {
        conversation.isAutomationPaused = true;
        conversation.pausedBy = null;
        conversation.pausedAt = nowIso();
        conversation.handoffReason = match.reason;
        recordEvent(conversation, "AI_HANDOFF", null, match.reason);
      }
    }, 1200);
  },
};
