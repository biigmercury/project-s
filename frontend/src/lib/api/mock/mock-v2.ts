import type { ApiClient } from "../contract";
import { ApiError } from "../errors";
import type {
  AppNotification,
  BillingSummary,
  Broadcast,
  BusinessMembership,
  CancelReason,
  ChatSync,
  Contact,
  ContactList,
  CostCategory,
  ImportFileType,
  ImportPreview,
  Member,
  NotificationType,
  OptInStatus,
  Role,
  RoleDTO,
  ScheduledMessage,
  SessionDTO,
  UserRef,
} from "../types";
import { ALL_PERMISSIONS, DEFAULT_PERMISSIONS, OWNER_ONLY, ROLE_LABEL, type Permission } from "@/lib/session/permissions";
import type { ConversationRow, LeadRow, MembershipRow, MockDb, MockUser } from "./seed";
import { DEFAULT_NOTIFICATION_SETTINGS, PRICES, type BroadcastRow, type ScheduledRow } from "./seed-v2";

/**
 * Mock implementations of the v2 endpoints (build plan, "API shapes to agree
 * first"). Same rules as the backend will enforce, so screens behave the same
 * when they switch to the real API.
 */

interface Access {
  user: MockUser;
  role: Role;
  can: (permission: Permission) => boolean;
}

export interface MockContext {
  db: () => MockDb;
  respond: <T>(produce: () => T) => Promise<T>;
  me: () => MockUser;
  requireMember: (businessId: string, permission?: Permission) => Access;
  session: (userId: string) => SessionDTO;
  setSignedInUser: (userId: string | null) => void;
  userRef: (id: string | null) => UserRef | null;
  serializeMember: (m: MembershipRow) => Member;
  findConversation: (businessId: string, conversationId: string) => ConversationRow;
  findLead: (businessId: string, leadId: string) => LeadRow;
  leadOf: (c: ConversationRow) => LeadRow;
  addEvent: (conversationId: string, type: "STATUS_CHANGED", actorId: string | null, detail?: string | null) => void;
  touch: (c: ConversationRow) => void;
  settle: (messageId: string, delayMs?: number) => void;
  nowIso: () => string;
  newId: (prefix: string) => string;
  badRequest: (message: string) => ApiError;
  conflict: (message: string) => ApiError;
  notFound: (message?: string) => ApiError;
  passwordRule: RegExp;
}

type V2Keys =
  | "signUp"
  | "verifyEmail"
  | "resendCode"
  | "forgotPassword"
  | "resetPassword"
  | "googleSignInUrl"
  | "createBusiness"
  | "getInvite"
  | "acceptInvite"
  | "inviteMember"
  | "resendInvite"
  | "updateMember"
  | "removeMember"
  | "listRoles"
  | "createRole"
  | "updateRole"
  | "deleteRole"
  | "listNotifications"
  | "markNotificationsRead"
  | "getNotificationSettings"
  | "updateNotificationSettings"
  | "getPushPublicKey"
  | "savePushSubscription"
  | "deletePushSubscription"
  | "listContacts"
  | "listContactLists"
  | "createContactList"
  | "renameContactList"
  | "deleteContactList"
  | "previewImport"
  | "confirmImport"
  | "getSync"
  | "startSync"
  | "cancelSync"
  | "listReview"
  | "resolveReview"
  | "listScheduled"
  | "scheduleMessage"
  | "updateScheduled"
  | "cancelScheduled"
  | "listBroadcasts"
  | "getBroadcast"
  | "estimateBroadcast"
  | "sendBroadcast"
  | "pauseBroadcast"
  | "resumeBroadcast"
  | "getBilling"
  | "setSpendLimit"
  | "listNumbers"
  | "addNumber";

/** The code every mock sign-up email "sends". Shown on the verify screen in mock mode. */
export const MOCK_EMAIL_CODE = "246810";
const CURRENCY = "NGN";
/** Broadcast pace: messages per minute (PRD: paced to protect the number). */
const PACE_PER_MINUTE = 20;
const BROADCAST_UNIT = PRICES.find((p) => p.category === "BROADCAST")!.unitMinor;

// ---------------------------------------------------------------------------
// Helpers shared with mock-client
// ---------------------------------------------------------------------------

export function setOptIn(db: MockDb, leadId: string, status: OptInStatus, source: string | null) {
  const row = db.optIns.find((o) => o.leadId === leadId);
  if (row) Object.assign(row, { status, source });
  else db.optIns.push({ leadId, status, source });
}

export function cancelScheduledFor(db: MockDb, leadId: string, reason: CancelReason) {
  for (const s of db.scheduled) {
    if (s.leadId === leadId && s.state === "SCHEDULED") Object.assign(s, { state: "CANCELLED", cancelReason: reason });
  }
}

function activeMembers(db: MockDb, businessId: string) {
  return db.memberships.filter((m) => m.businessId === businessId && !m.invited);
}

function canTakeOver(db: MockDb, m: MembershipRow): boolean {
  if (m.role !== "CUSTOM") return DEFAULT_PERMISSIONS[m.role].has("conversation:takeover");
  const role = db.roles.find((r) => r.id === m.roleId);
  return Boolean(role?.permissions.includes("conversation:takeover"));
}

function settingsOf(db: MockDb, userId: string, businessId: string) {
  return db.notificationSettings.find((s) => s.userId === userId && s.businessId === businessId) ?? DEFAULT_NOTIFICATION_SETTINGS;
}

/** "Needs a person" / "handed back" pings go to everyone who can take over (first come, first served). */
export function notifyStaff(
  db: MockDb,
  businessId: string,
  c: ConversationRow,
  type: Extract<NotificationType, "NEEDS_PERSON" | "HANDED_BACK">,
  actorId: string | null,
) {
  const lead = db.leads.find((l) => l.id === c.leadId);
  const name = lead?.name ?? lead?.profileName ?? lead?.phone ?? "A customer";
  const actor = db.users.find((u) => u.id === actorId)?.name;
  const text =
    type === "NEEDS_PERSON"
      ? `${name} needs a person${c.handoffReason ? `: ${c.handoffReason}` : ""}`
      : `${actor ?? "A teammate"} handed back ${name}. It needs a person.`;
  const createdAt = new Date().toISOString();
  for (const m of activeMembers(db, businessId)) {
    if (m.userId === actorId || !canTakeOver(db, m)) continue;
    const prefs = settingsOf(db, m.userId, businessId);
    if (type === "NEEDS_PERSON" ? !prefs.needsPerson : !prefs.handedBack) continue;
    db.notifications.push({
      id: `ntf_${Math.random().toString(36).slice(2, 10)}`,
      businessId,
      userId: m.userId,
      type,
      conversationId: c.id,
      text,
      createdAt,
      readAt: null,
    });
  }
}

function notifyUser(db: MockDb, businessId: string, userId: string, type: NotificationType, text: string) {
  db.notifications.push({
    id: `ntf_${Math.random().toString(36).slice(2, 10)}`,
    businessId,
    userId,
    type,
    conversationId: null,
    text,
    createdAt: new Date().toISOString(),
    readAt: null,
  });
}

/** Digits in international form; Nigerian local numbers (080…) become 234…. null when not a phone number. */
export function normalizePhone(raw: string): string | null {
  let digits = raw.replace(/[^\d+]/g, "");
  if (digits.startsWith("+")) digits = digits.slice(1);
  else if (digits.startsWith("00")) digits = digits.slice(2);
  else if (/^0\d{10}$/.test(digits)) digits = `234${digits.slice(1)}`;
  digits = digits.replace(/\D/g, "");
  return digits.length >= 10 && digits.length <= 15 ? digits : null;
}

function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === "," || ch === ";" || ch === "\t") {
      out.push(cell.trim());
      cell = "";
    } else cell += ch;
  }
  out.push(cell.trim());
  return out;
}

/** CSV: a header row with a phone column (and optional name column). */
export function parseCsv(text: string): { name: string | null; phone: string }[] {
  const lines = text.replace(/^﻿/, "").split(/\r?\n/).filter((l) => l.trim());
  if (lines.length === 0) return [];
  const header = splitCsvLine(lines[0]!).map((h) => h.toLowerCase());
  const phoneCol = header.findIndex((h) => /phone|mobile|whatsapp|number|tel/.test(h));
  const nameCol = header.findIndex((h) => /name/.test(h));
  const hasHeader = phoneCol !== -1;
  const rows = hasHeader ? lines.slice(1) : lines;
  return rows.map((line) => {
    const cells = splitCsvLine(line);
    const phone = hasHeader ? (cells[phoneCol] ?? "") : (cells.find((c) => /\d{7,}/.test(c)) ?? "");
    const name = hasHeader && nameCol !== -1 ? cells[nameCol] || null : (cells.find((c) => c && !/\d{7,}/.test(c)) ?? null);
    return { name, phone };
  });
}

/** vCard: one contact per BEGIN:VCARD block, FN for the name, first TEL for the phone. */
export function parseVcard(text: string): { name: string | null; phone: string }[] {
  return text
    .split(/BEGIN:VCARD/i)
    .slice(1)
    .map((block) => {
      const name = /^FN[^:]*:(.+)$/im.exec(block)?.[1]?.trim() ?? null;
      const phone = /^TEL[^:]*:(.+)$/im.exec(block)?.[1]?.trim() ?? "";
      return { name, phone };
    });
}

function fileTypeOf(name: string): ImportFileType | null {
  const lower = name.toLowerCase();
  if (lower.endsWith(".csv") || lower.endsWith(".txt")) return "CSV";
  if (lower.endsWith(".xlsx") || lower.endsWith(".xls")) return "EXCEL";
  if (lower.endsWith(".vcf")) return "VCARD";
  return null;
}

function monthOf(iso: string) {
  return iso.slice(0, 7);
}

// ---------------------------------------------------------------------------
// Methods
// ---------------------------------------------------------------------------

export function createV2Methods(ctx: MockContext): Pick<ApiClient, V2Keys> {
  const { respond, requireMember, nowIso, newId, badRequest, conflict, notFound, userRef } = ctx;
  const db = () => ctx.db();

  const forbidden = (message: string) => new ApiError(403, "FORBIDDEN", message);

  const createUserAndBusiness = (input: { name: string; email: string; password: string; businessName: string }) => {
    const user: MockUser = { id: newId("usr"), name: input.name, email: input.email, password: input.password, tourCompletedAt: null };
    db().users.push(user);
    const business = addBusiness(user.id, input.businessName);
    return { user, business };
  };

  const addBusiness = (userId: string, name: string) => {
    const id = newId("biz");
    const slug = `${name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}-${id.slice(-4)}`;
    db().businesses.push({ id, name, slug });
    db().memberships.push({ userId, businessId: id, role: "OWNER", createdAt: nowIso() });
    db().billing.push({ businessId: id, limitMinor: null, limitAction: "WARN" });
    db().syncs.push({
      businessId: id,
      status: "NOT_STARTED",
      sortMode: null,
      consentAt: null,
      chatsFound: 0,
      chatsSorted: 0,
      needsReview: 0,
      startedAt: null,
      finishedAt: null,
    });
    db().connections.push({ businessId: id, status: "DISCONNECTED", phone: null, connectedAt: null, lastError: null });
    const base = db().settings.find((s) => s.businessId === "biz_skillboost")!;
    db().settings.push({ ...structuredClone(base), businessId: id, updatedAt: nowIso() });
    return db().businesses.at(-1)!;
  };

  const validateNewAccount = (name: string, email: string, password: string) => {
    if (!name.trim()) throw badRequest("name: Enter your name");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) throw badRequest("email: Enter a valid email address");
    if (!ctx.passwordRule.test(password)) throw badRequest("password: Use at least 8 characters with letters and numbers");
  };

  const roleDTOs = (businessId: string): RoleDTO[] => {
    const count = (role: Role, roleId?: string) =>
      db().memberships.filter((m) => m.businessId === businessId && m.role === role && (roleId ? m.roleId === roleId : true)).length;
    const builtIn = (["OWNER", "MANAGER", "STAFF"] as const).map((role) => ({
      id: role,
      name: ROLE_LABEL[role],
      role,
      builtIn: true,
      permissions: [...DEFAULT_PERMISSIONS[role]],
      memberCount: count(role),
    }));
    const custom = db()
      .roles.filter((r) => r.businessId === businessId)
      .map((r) => ({ id: r.id, name: r.name, role: "CUSTOM" as const, builtIn: false, permissions: r.permissions, memberCount: count("CUSTOM", r.id) }));
    return [...builtIn, ...custom];
  };

  const resolveRole = (businessId: string, roleId: string): { role: Role; roleId?: string } => {
    if (roleId === "OWNER" || roleId === "MANAGER" || roleId === "STAFF") return { role: roleId };
    const custom = db().roles.find((r) => r.id === roleId && r.businessId === businessId);
    if (!custom) throw badRequest("roleId: Choose a role");
    return { role: "CUSTOM", roleId: custom.id };
  };

  const cleanPermissions = (permissions: string[]) => {
    const known = new Set<string>(ALL_PERMISSIONS);
    const out = [...new Set(permissions)].filter((p) => known.has(p) && !OWNER_ONLY.has(p as Permission));
    if (out.length === 0) throw badRequest("permissions: Tick at least one action");
    return out;
  };

  const optInOf = (leadId: string): OptInStatus => db().optIns.find((o) => o.leadId === leadId)?.status ?? "UNKNOWN";

  const serializeContact = (l: LeadRow): Contact => {
    const o = db().optIns.find((x) => x.leadId === l.id);
    return {
      id: l.id,
      name: l.name ?? l.profileName,
      phone: l.phone ?? "",
      optIn: o?.status ?? "UNKNOWN",
      optInSource: o?.source ?? null,
      listIds: db().listMembers.filter((m) => m.leadId === l.id).map((m) => m.listId),
      conversationId: db().conversations.find((c) => c.leadId === l.id)?.id ?? null,
      createdAt: l.firstContactAt,
    };
  };

  const serializeList = (businessId: string, id: string): ContactList => {
    const row = db().lists.find((l) => l.id === id && l.businessId === businessId);
    if (!row) throw notFound("List not found");
    const members = db().listMembers.filter((m) => m.listId === id);
    return {
      id: row.id,
      name: row.name,
      contactCount: members.length,
      optedInCount: members.filter((m) => optInOf(m.leadId) === "OPTED_IN").length,
      createdAt: row.createdAt,
    };
  };

  const serializeScheduled = (s: ScheduledRow): ScheduledMessage => {
    const lead = db().leads.find((l) => l.id === s.leadId);
    return {
      id: s.id,
      leadId: s.leadId,
      conversationId: db().conversations.find((c) => c.leadId === s.leadId)?.id ?? null,
      leadName: lead ? (lead.name ?? lead.profileName ?? lead.phone) : null,
      text: s.text,
      sendAt: s.sendAt,
      state: s.state,
      cancelReason: s.cancelReason,
      createdBy: userRef(s.createdById),
      createdAt: s.createdAt,
    };
  };

  const serializeBroadcast = (b: BroadcastRow): Broadcast => ({
    id: b.id,
    name: b.name,
    text: b.text,
    templateName: b.templateName,
    listId: b.listId,
    listName: db().lists.find((l) => l.id === b.listId)?.name ?? null,
    state: b.state,
    scheduledAt: b.scheduledAt,
    startedAt: b.startedAt,
    finishedAt: b.finishedAt,
    counts: { ...b.counts },
    costMinor: b.costMinor,
    currency: CURRENCY,
    createdBy: userRef(b.createdById),
    createdAt: b.createdAt,
  });

  const recipientsFor = (businessId: string, listId: string | null) => {
    const leadIds = listId
      ? db().listMembers.filter((m) => m.listId === listId).map((m) => m.leadId)
      : db().leads.filter((l) => l.businessId === businessId).map((l) => l.id);
    const statuses = leadIds.map(optInOf);
    return {
      leadIds: leadIds.filter((_, i) => statuses[i] === "OPTED_IN"),
      optedOut: statuses.filter((s) => s === "OPTED_OUT").length,
      noOptIn: statuses.filter((s) => s === "UNKNOWN").length,
    };
  };

  const spentThisMonth = (businessId: string) => {
    const month = monthOf(nowIso());
    const unit = new Map(PRICES.map((p) => [p.category, p.unitMinor]));
    return db()
      .usage.filter((u) => u.businessId === businessId && u.date.startsWith(month))
      .reduce((sum, u) => sum + u.messages * (unit.get(u.category) ?? 0), 0);
  };

  const billingSummary = (businessId: string, month = monthOf(nowIso())): BillingSummary => {
    const settings = db().billing.find((b) => b.businessId === businessId) ?? { limitMinor: null, limitAction: "WARN" as const };
    const rows = db().usage.filter((u) => u.businessId === businessId && u.date.startsWith(month));
    const unit = new Map(PRICES.map((p) => [p.category, p.unitMinor]));
    const categories: CostCategory[] = ["AUTO_REPLY", "STAFF_REPLY", "FOLLOW_UP", "BROADCAST", "TEMPLATE"];
    const byCategory = categories.map((category) => {
      const messages = rows.filter((r) => r.category === category).reduce((a, r) => a + r.messages, 0);
      return { category, messages, costMinor: messages * (unit.get(category) ?? 0) };
    });
    const dailyMap = new Map<string, number>();
    for (const r of rows) dailyMap.set(r.date, (dailyMap.get(r.date) ?? 0) + r.messages * (unit.get(r.category) ?? 0));
    return {
      month,
      currency: CURRENCY,
      spentMinor: byCategory.reduce((a, c) => a + c.costMinor, 0),
      limitMinor: settings.limitMinor,
      limitAction: settings.limitAction,
      byCategory,
      prices: PRICES,
      daily: [...dailyMap.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, costMinor]) => ({ date, costMinor })),
    };
  };

  const addUsage = (businessId: string, category: CostCategory, messages: number) => {
    const date = nowIso().slice(0, 10);
    const row = db().usage.find((u) => u.businessId === businessId && u.date === date && u.category === category);
    if (row) row.messages += messages;
    else db().usage.push({ businessId, date, category, messages });
  };

  /** Simulated sending: progress every second at a sped-up pace, then results. */
  const runBroadcast = (b: BroadcastRow) => {
    const step = Math.max(1, Math.ceil(b.counts.total / 8));
    const timer = setInterval(() => {
      if (b.state !== "SENDING") {
        clearInterval(timer);
        return;
      }
      const batch = Math.min(step, b.counts.total - b.counts.sent - b.counts.failed);
      const failed = batch > 3 ? 1 : 0;
      b.counts.sent += batch - failed;
      b.counts.failed += failed;
      b.counts.delivered = Math.round(b.counts.sent * 0.97);
      b.counts.read = Math.round(b.counts.delivered * 0.7);
      b.counts.replied = Math.round(b.counts.read * 0.15);
      b.costMinor = b.counts.delivered * BROADCAST_UNIT;
      if (b.counts.sent + b.counts.failed >= b.counts.total) {
        clearInterval(timer);
        b.state = "DONE";
        b.finishedAt = nowIso();
        addUsage(b.businessId, "BROADCAST", b.counts.delivered);
        if (b.createdById) notifyUser(db(), b.businessId, b.createdById, "BROADCAST_DONE", `"${b.name}" finished: ${b.counts.delivered} delivered, ${b.counts.failed} failed`);
      }
    }, 1000);
  };

  return {
    // Sign-up and sign-in --------------------------------------------------------
    signUp: (input) =>
      respond(() => {
        validateNewAccount(input.name, input.email, input.password);
        if (!input.businessName.trim()) throw badRequest("businessName: Enter your business name");
        const email = input.email.trim().toLowerCase();
        if (db().users.some((u) => u.email.toLowerCase() === email)) throw conflict("An account with this email already exists. Sign in instead.");
        db().pendingSignups = db().pendingSignups.filter((p) => p.email !== email);
        db().pendingSignups.push({ email, name: input.name.trim(), businessName: input.businessName.trim(), password: input.password, code: MOCK_EMAIL_CODE });
      }),

    verifyEmail: ({ email, code }) =>
      respond(() => {
        const pending = db().pendingSignups.find((p) => p.email === email.trim().toLowerCase());
        if (!pending) throw badRequest("code: This code has expired. Send a new one.");
        if (pending.code !== code.trim()) throw badRequest("code: That code isn't right. Check the email and try again.");
        db().pendingSignups = db().pendingSignups.filter((p) => p !== pending);
        const { user } = createUserAndBusiness(pending);
        ctx.setSignedInUser(user.id);
        return ctx.session(user.id);
      }),

    resendCode: ({ email }) =>
      respond(() => {
        if (!db().pendingSignups.some((p) => p.email === email.trim().toLowerCase())) throw badRequest("email: Start sign-up again");
      }),

    forgotPassword: ({ email }) =>
      respond(() => {
        const user = db().users.find((u) => u.email.toLowerCase() === email.trim().toLowerCase());
        if (user) db().resetTokens.push({ token: `reset-${user.id}`, email: user.email });
      }),

    resetPassword: ({ token, password }) =>
      respond(() => {
        const row = db().resetTokens.find((t) => t.token === token);
        if (!row) throw badRequest("token: This link has expired. Ask for a new one.");
        if (!ctx.passwordRule.test(password)) throw badRequest("password: Use at least 8 characters with letters and numbers");
        db().users.find((u) => u.email === row.email)!.password = password;
        db().resetTokens = db().resetTokens.filter((t) => t !== row);
      }),

    // The mock has no Google: the button signs in as the demo owner.
    googleSignInUrl: (returnTo) => `/sign-in?mockGoogle=1&next=${encodeURIComponent(returnTo)}`,

    createBusiness: ({ name }) =>
      respond((): BusinessMembership => {
        const user = ctx.me();
        if (!name.trim() || name.trim().length > 120) throw badRequest("name: Enter the business name (120 characters max)");
        const b = addBusiness(user.id, name.trim());
        return ctx.session(user.id).businesses.find((x) => x.id === b.id)!;
      }),

    getInvite: (token) =>
      respond(() => {
        const invite = db().invites.find((i) => i.token === token);
        if (!invite) throw notFound("This invite link has expired or was already used");
        const business = db().businesses.find((b) => b.id === invite.businessId)!;
        const custom = db().roles.find((r) => r.id === invite.roleId);
        const user = db().users.find((u) => u.id === invite.userId)!;
        return {
          email: invite.email,
          businessName: business.name,
          roleName: custom?.name ?? ROLE_LABEL[invite.role],
          invitedBy: userRef(invite.invitedById)?.name ?? "The owner",
          hasAccount: Boolean(user.password),
        };
      }),

    acceptInvite: (token, input) =>
      respond(() => {
        const invite = db().invites.find((i) => i.token === token);
        if (!invite) throw notFound("This invite link has expired or was already used");
        const user = db().users.find((u) => u.id === invite.userId)!;
        if (!user.password) {
          validateNewAccount(input.name ?? "", user.email, input.password ?? "");
          user.name = input.name!.trim();
          user.password = input.password!;
        }
        const m = db().memberships.find((x) => x.userId === user.id && x.businessId === invite.businessId);
        if (m) m.invited = false;
        db().invites = db().invites.filter((i) => i !== invite);
        ctx.setSignedInUser(user.id);
        return ctx.session(user.id);
      }),

    // Team --------------------------------------------------------------------
    inviteMember: (businessId, { email, roleId }) =>
      respond(() => {
        const { user: inviter } = requireMember(businessId, "members:manage");
        const clean = email.trim().toLowerCase();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) throw badRequest("email: Enter a valid email address");
        if (roleId === "OWNER") throw badRequest("roleId: A business has one owner");
        const role = resolveRole(businessId, roleId);
        let user = db().users.find((u) => u.email.toLowerCase() === clean);
        if (user && db().memberships.some((m) => m.userId === user!.id && m.businessId === businessId)) {
          throw conflict("This person is already in the team");
        }
        if (!user) {
          user = { id: newId("usr"), name: "", email: clean, password: "", tourCompletedAt: null };
          db().users.push(user);
        }
        const row: MembershipRow = { userId: user.id, businessId, ...role, invited: true, createdAt: nowIso() };
        db().memberships.push(row);
        db().invites.push({ token: `inv-${user.id}`, businessId, userId: user.id, email: clean, ...role, invitedById: inviter.id, createdAt: nowIso() });
        return ctx.serializeMember(row);
      }),

    resendInvite: (businessId, userId) =>
      respond(() => {
        requireMember(businessId, "members:manage");
        if (!db().invites.some((i) => i.userId === userId && i.businessId === businessId)) throw notFound("Invite not found");
      }),

    updateMember: (businessId, userId, { roleId }) =>
      respond(() => {
        requireMember(businessId, "members:manage");
        const m = db().memberships.find((x) => x.userId === userId && x.businessId === businessId);
        if (!m) throw notFound("Member not found");
        if (m.role === "OWNER") throw conflict("A business always keeps one owner. The owner's role can't be changed here.");
        if (roleId === "OWNER") throw badRequest("roleId: A business has one owner");
        Object.assign(m, { roleId: undefined }, resolveRole(businessId, roleId));
        return ctx.serializeMember(m);
      }),

    removeMember: (businessId, userId) =>
      respond(() => {
        const { user } = requireMember(businessId, "members:manage");
        const m = db().memberships.find((x) => x.userId === userId && x.businessId === businessId);
        if (!m) throw notFound("Member not found");
        if (m.role === "OWNER") throw conflict("The owner can't be removed");
        if (userId === user.id) throw conflict("You can't remove yourself");
        db().memberships = db().memberships.filter((x) => x !== m);
        db().invites = db().invites.filter((i) => !(i.userId === userId && i.businessId === businessId));
        for (const l of db().leads) if (l.businessId === businessId && l.assigneeId === userId) l.assigneeId = null;
        for (const c of db().conversations) {
          if (c.businessId === businessId && c.mode === "HUMAN" && c.takenOverById === userId) {
            Object.assign(c, { mode: "NEEDS_PERSON", takenOverById: null, modeChangedAt: nowIso(), handoffReason: "Handler left the team" });
            notifyStaff(db(), businessId, c, "NEEDS_PERSON", null);
          }
        }
      }),

    listRoles: (businessId) =>
      respond(() => {
        requireMember(businessId);
        return { items: roleDTOs(businessId) };
      }),

    createRole: (businessId, input) =>
      respond(() => {
        requireMember(businessId, "members:manage");
        const name = input.name.trim();
        if (!name || name.length > 40) throw badRequest("name: Name the role (40 characters max)");
        const taken = roleDTOs(businessId).some((r) => r.name.toLowerCase() === name.toLowerCase());
        if (taken) throw conflict(`There's already a role called "${name}"`);
        const row = { id: newId("role"), businessId, name, permissions: cleanPermissions(input.permissions), createdAt: nowIso() };
        db().roles.push(row);
        return roleDTOs(businessId).find((r) => r.id === row.id)!;
      }),

    updateRole: (businessId, roleId, input) =>
      respond(() => {
        requireMember(businessId, "members:manage");
        const row = db().roles.find((r) => r.id === roleId && r.businessId === businessId);
        if (!row) throw forbidden("Built-in roles can't be changed");
        if (input.name !== undefined) {
          const name = input.name.trim();
          if (!name || name.length > 40) throw badRequest("name: Name the role (40 characters max)");
          if (roleDTOs(businessId).some((r) => r.id !== roleId && r.name.toLowerCase() === name.toLowerCase())) {
            throw conflict(`There's already a role called "${name}"`);
          }
          row.name = name;
        }
        if (input.permissions) row.permissions = cleanPermissions(input.permissions);
        return roleDTOs(businessId).find((r) => r.id === row.id)!;
      }),

    deleteRole: (businessId, roleId) =>
      respond(() => {
        requireMember(businessId, "members:manage");
        const row = db().roles.find((r) => r.id === roleId && r.businessId === businessId);
        if (!row) throw forbidden("Built-in roles can't be deleted");
        const using = db().memberships.filter((m) => m.businessId === businessId && m.roleId === roleId).length;
        if (using) throw conflict(`${using} ${using === 1 ? "person has" : "people have"} this role. Give them another role first.`);
        db().roles = db().roles.filter((r) => r !== row);
      }),

    // Notifications --------------------------------------------------------------
    listNotifications: (businessId, { unread }) =>
      respond(() => {
        const { user } = requireMember(businessId);
        const mine = db()
          .notifications.filter((n) => n.businessId === businessId && n.userId === user.id)
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        const items: AppNotification[] = (unread ? mine.filter((n) => !n.readAt) : mine).slice(0, 50).map((n) => ({
          id: n.id,
          type: n.type,
          conversationId: n.conversationId,
          text: n.text,
          createdAt: n.createdAt,
          readAt: n.readAt,
        }));
        return { items, unread: mine.filter((n) => !n.readAt).length };
      }),

    markNotificationsRead: (businessId, input) =>
      respond(() => {
        const { user } = requireMember(businessId);
        const ids = "ids" in input ? new Set(input.ids) : null;
        const at = nowIso();
        for (const n of db().notifications) {
          if (n.businessId === businessId && n.userId === user.id && !n.readAt && (!ids || ids.has(n.id))) n.readAt = at;
        }
      }),

    getNotificationSettings: (businessId) =>
      respond(() => {
        const { user } = requireMember(businessId);
        const { userId: _u, businessId: _b, ...rest } = { userId: "", businessId: "", ...settingsOf(db(), user.id, businessId) };
        void _u;
        void _b;
        return rest;
      }),

    updateNotificationSettings: (businessId, input) =>
      respond(() => {
        const { user } = requireMember(businessId);
        let row = db().notificationSettings.find((s) => s.userId === user.id && s.businessId === businessId);
        if (!row) {
          row = { userId: user.id, businessId, ...DEFAULT_NOTIFICATION_SETTINGS };
          db().notificationSettings.push(row);
        }
        Object.assign(row, input);
        const { userId: _u, businessId: _b, ...rest } = row;
        void _u;
        void _b;
        return rest;
      }),

    // The mock has no push server: the in-app bell and browser notifications cover it.
    getPushPublicKey: () => respond(() => null),
    savePushSubscription: (subscription) =>
      respond(() => {
        const user = ctx.me();
        if (subscription.endpoint) db().pushSubscriptions.push({ userId: user.id, endpoint: subscription.endpoint });
      }),
    deletePushSubscription: (endpoint) =>
      respond(() => {
        db().pushSubscriptions = db().pushSubscriptions.filter((s) => s.endpoint !== endpoint);
      }),

    // Contacts -----------------------------------------------------------------
    listContacts: (businessId, q) =>
      respond(() => {
        requireMember(businessId);
        const limit = Math.min(Math.max(q.limit ?? 50, 1), 200);
        const search = q.search?.trim().toLowerCase();
        const digits = q.search?.replace(/\D/g, "") ?? "";
        const inList = q.listId ? new Set(db().listMembers.filter((m) => m.listId === q.listId).map((m) => m.leadId)) : null;
        const rows = db()
          .leads.filter((l) => l.businessId === businessId && l.phone)
          .filter((l) => !inList || inList.has(l.id))
          .filter((l) => !q.optIn || optInOf(l.id) === q.optIn)
          .filter((l) => {
            if (!search) return true;
            const nameHit = [l.name, l.profileName].some((n) => n?.toLowerCase().includes(search));
            return nameHit || (digits.length >= 3 && (l.phone ?? "").includes(digits));
          })
          .sort((a, b) => (a.name ?? a.profileName ?? "").localeCompare(b.name ?? b.profileName ?? ""));
        const start = q.cursor ? rows.findIndex((l) => l.id === q.cursor) + 1 : 0;
        const page = rows.slice(start, start + limit);
        return {
          items: page.map(serializeContact),
          nextCursor: start + limit < rows.length ? (page.at(-1)?.id ?? null) : null,
          total: rows.length,
        };
      }),

    listContactLists: (businessId) =>
      respond(() => {
        requireMember(businessId);
        const items = db()
          .lists.filter((l) => l.businessId === businessId)
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
          .map((l) => serializeList(businessId, l.id));
        return { items };
      }),

    createContactList: (businessId, { name }) =>
      respond(() => {
        requireMember(businessId, "contacts:lists");
        const clean = name.trim();
        if (!clean || clean.length > 80) throw badRequest("name: Name the list (80 characters max)");
        if (db().lists.some((l) => l.businessId === businessId && l.name.toLowerCase() === clean.toLowerCase())) {
          throw conflict(`There's already a list called "${clean}"`);
        }
        const id = newId("lst");
        db().lists.push({ id, businessId, name: clean, createdAt: nowIso() });
        return serializeList(businessId, id);
      }),

    renameContactList: (businessId, listId, { name }) =>
      respond(() => {
        requireMember(businessId, "contacts:lists");
        const row = db().lists.find((l) => l.id === listId && l.businessId === businessId);
        if (!row) throw notFound("List not found");
        const clean = name.trim();
        if (!clean || clean.length > 80) throw badRequest("name: Name the list (80 characters max)");
        row.name = clean;
        return serializeList(businessId, listId);
      }),

    deleteContactList: (businessId, listId) =>
      respond(() => {
        requireMember(businessId, "contacts:lists");
        if (!db().lists.some((l) => l.id === listId && l.businessId === businessId)) throw notFound("List not found");
        db().lists = db().lists.filter((l) => l.id !== listId);
        db().listMembers = db().listMembers.filter((m) => m.listId !== listId);
      }),

    previewImport: async (businessId, file) => {
      const type = fileTypeOf(file.name);
      const text = type === "EXCEL" ? "" : await file.text();
      return respond((): ImportPreview => {
        requireMember(businessId, "contacts:import");
        if (!type) throw badRequest("file: Choose a CSV, Excel (.xlsx) or vCard (.vcf) file");
        if (file.size > 5 * 1024 * 1024) throw badRequest("file: Files can be at most 5 MB");
        // The mock can't read Excel; it returns a sample so the flow can be tried. The backend parses it.
        const parsed =
          type === "CSV"
            ? parseCsv(text)
            : type === "VCARD"
              ? parseVcard(text)
              : [
                  { name: "Excel Contact One", phone: "08031112222" },
                  { name: "Excel Contact Two", phone: "08031113333" },
                  { name: "No number", phone: "" },
                ];
        if (parsed.length === 0) throw badRequest("file: We couldn't find any contacts in this file");
        const existing = new Set(db().leads.filter((l) => l.businessId === businessId).map((l) => l.phone));
        const seen = new Set<string>();
        const rows = parsed.map((r) => {
          const phone = normalizePhone(r.phone);
          if (!phone) return { name: r.name, phone: r.phone, status: "INVALID" as const, reason: r.phone ? "Not a phone number" : "No phone number" };
          if (existing.has(phone) || seen.has(phone)) return { name: r.name, phone, status: "DUPLICATE" as const };
          seen.add(phone);
          return { name: r.name, phone, status: "NEW" as const };
        });
        const importId = newId("imp");
        db().imports.push({ importId, businessId, rows });
        return {
          importId,
          fileName: file.name,
          fileType: type,
          total: rows.length,
          new: rows.filter((r) => r.status === "NEW").length,
          duplicates: rows.filter((r) => r.status === "DUPLICATE").length,
          invalid: rows.filter((r) => r.status === "INVALID").length,
          sample: rows.slice(0, 8),
        };
      });
    },

    confirmImport: (businessId, input) =>
      respond(() => {
        requireMember(businessId, "contacts:import");
        const pending = db().imports.find((i) => i.importId === input.importId && i.businessId === businessId);
        if (!pending) throw badRequest("importId: This preview expired. Choose the file again.");
        let listId = input.listId ?? null;
        if (!listId && input.newListName?.trim()) {
          listId = newId("lst");
          db().lists.push({ id: listId, businessId, name: input.newListName.trim(), createdAt: nowIso() });
        }
        if (listId && !db().lists.some((l) => l.id === listId && l.businessId === businessId)) throw badRequest("listId: Choose a list");
        let added = 0;
        let updated = 0;
        for (const r of pending.rows) {
          if (r.status === "INVALID") continue;
          let lead = db().leads.find((l) => l.businessId === businessId && l.phone === r.phone);
          if (!lead) {
            lead = {
              id: newId("lead"),
              businessId,
              name: r.name,
              profileName: null,
              phone: r.phone,
              source: "Imported",
              status: "NEW",
              statusSetById: null,
              statusSetByAutomation: false,
              statusSetAt: null,
              assigneeId: null,
              followUpDueAt: null,
              notes: null,
              interests: [],
              firstContactAt: nowIso(),
              lastMessageAt: null,
              avatarUrl: null,
            };
            db().leads.push(lead);
            added++;
            setOptIn(db(), lead.id, input.messagedFirst ? "OPTED_IN" : "UNKNOWN", input.messagedFirst ? "Imported: messaged first" : "Imported");
          } else {
            updated++;
          }
          if (listId && !db().listMembers.some((m) => m.listId === listId && m.leadId === lead!.id)) {
            db().listMembers.push({ listId, leadId: lead.id });
          }
        }
        db().imports = db().imports.filter((i) => i !== pending);
        return { added, updated, skipped: pending.rows.filter((r) => r.status === "INVALID").length, listId };
      }),

    // Chat sync -----------------------------------------------------------------
    getSync: (businessId) =>
      respond((): ChatSync => {
        requireMember(businessId);
        const { businessId: _b, ...rest } = db().syncs.find((s) => s.businessId === businessId)!;
        void _b;
        return rest;
      }),

    cancelSync: (businessId) =>
      respond((): ChatSync => {
        requireMember(businessId, "connection:manage");
        const sync = db().syncs.find((s) => s.businessId === businessId)!;
        if (sync.status === "SYNCING" || sync.status === "SORTING") Object.assign(sync, { status: sync.finishedAt ? "DONE" : "NOT_STARTED" });
        const { businessId: _b, ...rest } = sync;
        void _b;
        return rest;
      }),

    startSync: (businessId, { sortMode, consent }) =>
      respond((): ChatSync => {
        requireMember(businessId, "connection:manage");
        if (sortMode === "AUTOMATIC" && !consent) throw badRequest("consent: Agree to recent chats being read before sorting automatically");
        const connection = db().connections.find((c) => c.businessId === businessId);
        if (connection?.status !== "CONNECTED") throw conflict("Connect WhatsApp before syncing chats");
        const sync = db().syncs.find((s) => s.businessId === businessId)!;
        if (sync.status === "SYNCING" || sync.status === "SORTING") throw conflict("A sync is already running");
        const leads = db().leads.filter((l) => l.businessId === businessId);
        Object.assign(sync, {
          status: "SYNCING",
          sortMode,
          consentAt: consent ? nowIso() : null,
          chatsFound: 0,
          chatsSorted: 0,
          needsReview: 0,
          startedAt: nowIso(),
          finishedAt: null,
        });
        const total = leads.length;
        const unsure = leads.slice(-2);
        const sortedTarget = total - unsure.length;
        // Importing: climb the "found" count over ~2s so the preview shows live progress.
        for (let i = 1; i <= 5; i++) {
          setTimeout(() => {
            if (sync.status === "SYNCING") sync.chatsFound = Math.round((total * i) / 5);
          }, 400 * i);
        }
        setTimeout(() => {
          if (sync.status !== "SYNCING") return;
          Object.assign(sync, { status: sortMode === "AUTOMATIC" ? "SORTING" : "DONE", chatsFound: total, chatsSorted: 0, finishedAt: sortMode === "AUTOMATIC" ? null : nowIso() });
        }, 2000);
        if (sortMode === "AUTOMATIC") {
          // Sorting: climb the percentage from 0 to ~90% over ~4s before it finishes.
          for (let i = 1; i <= 8; i++) {
            setTimeout(() => {
              if (sync.status === "SORTING") sync.chatsSorted = Math.round((sortedTarget * i) / 9);
            }, 2000 + 450 * i);
          }
          setTimeout(() => {
            if (sync.status !== "SORTING") return;
            db().review = db().review.filter((r) => r.businessId !== businessId);
            unsure.forEach((l, i) => db().review.push({ businessId, leadId: l.id, suggestedStatus: i ? "LOST" : "ENGAGED", confidence: i ? 0.44 : 0.58 }));
            Object.assign(sync, { status: "DONE", chatsSorted: sortedTarget, needsReview: unsure.length, finishedAt: nowIso() });
          }, 6050);
        }
        const { businessId: _b, ...rest } = sync;
        void _b;
        return rest;
      }),

    listReview: (businessId) =>
      respond(() => {
        requireMember(businessId, "lead:update");
        const items = db()
          .review.filter((r) => r.businessId === businessId)
          .map((r) => {
            const lead = db().leads.find((l) => l.id === r.leadId)!;
            const c = db().conversations.find((x) => x.leadId === r.leadId);
            const last = db()
              .messages.filter((m) => m.conversationId === c?.id)
              .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
              .at(-1);
            return {
              leadId: r.leadId,
              conversationId: c?.id ?? "",
              name: lead.name ?? lead.profileName,
              phone: lead.phone ?? "",
              suggestedStatus: r.suggestedStatus,
              confidence: r.confidence,
              lastMessage: last?.text ?? "",
            };
          });
        return { items };
      }),

    resolveReview: (businessId, leadId, { status }) =>
      respond(() => {
        const { user } = requireMember(businessId, "lead:update");
        const lead = ctx.findLead(businessId, leadId);
        Object.assign(lead, { status, statusSetById: user.id, statusSetAt: nowIso(), statusSetByAutomation: false });
        db().review = db().review.filter((r) => !(r.businessId === businessId && r.leadId === leadId));
        const sync = db().syncs.find((s) => s.businessId === businessId);
        if (sync) sync.needsReview = db().review.filter((r) => r.businessId === businessId).length;
      }),

    // Scheduled follow-ups -----------------------------------------------------------
    listScheduled: (businessId, q) =>
      respond(() => {
        requireMember(businessId);
        const items = db()
          .scheduled.filter((s) => s.businessId === businessId && (!q.leadId || s.leadId === q.leadId) && (!q.state || s.state === q.state))
          .sort((a, b) => a.sendAt.localeCompare(b.sendAt))
          .map(serializeScheduled);
        return { items };
      }),

    scheduleMessage: (businessId, input) =>
      respond(() => {
        const { user } = requireMember(businessId, "followup:schedule");
        const lead = ctx.findLead(businessId, input.leadId);
        const text = input.text.trim();
        if (!text) throw badRequest("text: Write the message");
        if (text.length > 1000) throw badRequest("text: Follow-ups can be at most 1000 characters");
        if (new Date(input.sendAt).getTime() < Date.now() + 5 * 60_000) throw badRequest("sendAt: Pick a time at least 5 minutes from now");
        const optIn = optInOf(lead.id);
        if (optIn === "OPTED_OUT") throw conflict("This customer opted out. They can't get follow-ups.");
        if (optIn !== "OPTED_IN") throw conflict("This contact hasn't opted in, so follow-ups can't be sent to them.");
        if (lead.status === "CONVERTED" || lead.status === "LOST") throw conflict("Follow-ups stop once a lead is Converted or Lost");
        const row: ScheduledRow = {
          id: newId("sch"),
          businessId,
          leadId: lead.id,
          text,
          sendAt: input.sendAt,
          state: "SCHEDULED",
          cancelReason: null,
          createdById: user.id,
          createdAt: nowIso(),
        };
        db().scheduled.push(row);
        return serializeScheduled(row);
      }),

    updateScheduled: (businessId, id, input) =>
      respond(() => {
        requireMember(businessId, "followup:schedule");
        const row = db().scheduled.find((s) => s.id === id && s.businessId === businessId);
        if (!row) throw notFound("Scheduled message not found");
        if (row.state !== "SCHEDULED") throw conflict("Only scheduled messages can be changed");
        if (input.text !== undefined) {
          if (!input.text.trim()) throw badRequest("text: Write the message");
          row.text = input.text.trim();
        }
        if (input.sendAt !== undefined) {
          if (new Date(input.sendAt).getTime() < Date.now() + 5 * 60_000) throw badRequest("sendAt: Pick a time at least 5 minutes from now");
          row.sendAt = input.sendAt;
        }
        return serializeScheduled(row);
      }),

    cancelScheduled: (businessId, id) =>
      respond(() => {
        requireMember(businessId, "followup:schedule");
        const row = db().scheduled.find((s) => s.id === id && s.businessId === businessId);
        if (!row) throw notFound("Scheduled message not found");
        if (row.state === "SCHEDULED") Object.assign(row, { state: "CANCELLED", cancelReason: "BY_USER" });
        return serializeScheduled(row);
      }),

    // Broadcasts -----------------------------------------------------------------
    listBroadcasts: (businessId) =>
      respond(() => {
        requireMember(businessId, "broadcast:send");
        const items = db()
          .broadcasts.filter((b) => b.businessId === businessId)
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
          .map(serializeBroadcast);
        return { items };
      }),

    getBroadcast: (businessId, id) =>
      respond(() => {
        requireMember(businessId, "broadcast:send");
        const row = db().broadcasts.find((b) => b.id === id && b.businessId === businessId);
        if (!row) throw notFound("Broadcast not found");
        return serializeBroadcast(row);
      }),

    estimateBroadcast: (businessId, { listId }) =>
      respond(() => {
        requireMember(businessId, "broadcast:send");
        if (listId && !db().lists.some((l) => l.id === listId && l.businessId === businessId)) throw badRequest("listId: Choose a list");
        const r = recipientsFor(businessId, listId);
        const costMinor = r.leadIds.length * BROADCAST_UNIT;
        const limit = db().billing.find((b) => b.businessId === businessId)?.limitMinor ?? null;
        return {
          recipients: r.leadIds.length,
          skippedOptedOut: r.optedOut,
          skippedNoOptIn: r.noOptIn,
          costMinor,
          currency: CURRENCY,
          durationMinutes: Math.max(1, Math.ceil(r.leadIds.length / PACE_PER_MINUTE)),
          remainingAfterMinor: limit === null ? null : limit - spentThisMonth(businessId) - costMinor,
        };
      }),

    sendBroadcast: (businessId, input) =>
      respond(() => {
        const { user } = requireMember(businessId, "broadcast:send");
        const name = input.name.trim();
        const text = input.text.trim();
        if (!name) throw badRequest("name: Name this broadcast");
        if (!text) throw badRequest("text: Write the message");
        if (text.length > 1024) throw badRequest("text: Broadcasts can be at most 1024 characters");
        if (!/stop/i.test(text)) throw badRequest("text: Add a line telling people how to stop, e.g. Reply STOP to stop these messages.");
        const r = recipientsFor(businessId, input.listId);
        if (r.leadIds.length === 0) throw conflict("Nobody in this group has opted in, so there's no one to send to");
        const billing = db().billing.find((b) => b.businessId === businessId);
        const cost = r.leadIds.length * BROADCAST_UNIT;
        if (billing?.limitMinor != null && billing.limitAction === "BLOCK" && spentThisMonth(businessId) + cost > billing.limitMinor) {
          throw conflict("This broadcast would go over this month's spend limit. Ask the owner to raise it.");
        }
        const later = input.scheduledAt && new Date(input.scheduledAt).getTime() > Date.now() + 60_000;
        const row: BroadcastRow = {
          id: newId("brd"),
          businessId,
          name,
          text,
          templateName: input.templateName ?? null,
          listId: input.listId,
          state: later ? "DRAFT" : "SENDING",
          scheduledAt: input.scheduledAt ?? null,
          startedAt: later ? null : nowIso(),
          finishedAt: null,
          counts: { total: r.leadIds.length, sent: 0, delivered: 0, read: 0, replied: 0, failed: 0 },
          costMinor: 0,
          createdById: user.id,
          createdAt: nowIso(),
        };
        db().broadcasts.push(row);
        if (!later) runBroadcast(row);
        return serializeBroadcast(row);
      }),

    pauseBroadcast: (businessId, id) =>
      respond(() => {
        requireMember(businessId, "broadcast:send");
        const row = db().broadcasts.find((b) => b.id === id && b.businessId === businessId);
        if (!row) throw notFound("Broadcast not found");
        if (row.state !== "SENDING") throw conflict("Only a broadcast that's sending can be paused");
        row.state = "PAUSED";
        return serializeBroadcast(row);
      }),

    resumeBroadcast: (businessId, id) =>
      respond(() => {
        requireMember(businessId, "broadcast:send");
        const row = db().broadcasts.find((b) => b.id === id && b.businessId === businessId);
        if (!row) throw notFound("Broadcast not found");
        if (row.state !== "PAUSED") throw conflict("Only a paused broadcast can be resumed");
        row.state = "SENDING";
        runBroadcast(row);
        return serializeBroadcast(row);
      }),

    // Billing ----------------------------------------------------------------------
    getBilling: (businessId, month) =>
      respond(() => {
        requireMember(businessId, "billing:view");
        return billingSummary(businessId, month);
      }),

    setSpendLimit: (businessId, { limitMinor }) =>
      respond(() => {
        const { role } = requireMember(businessId, "billing:view");
        if (role !== "OWNER") throw forbidden("Only the owner can change the spend limit");
        if (limitMinor !== null && (!Number.isInteger(limitMinor) || limitMinor < 0)) throw badRequest("limitMinor: Enter an amount");
        const row = db().billing.find((b) => b.businessId === businessId);
        if (row) row.limitMinor = limitMinor;
        else db().billing.push({ businessId, limitMinor, limitAction: "WARN" });
        return billingSummary(businessId);
      }),

    // WhatsApp numbers ---------------------------------------------------------------
    listNumbers: (businessId) =>
      respond(() => {
        requireMember(businessId);
        const items = db()
          .numbers.filter((n) => n.businessId === businessId)
          .map(({ businessId: _b, ...rest }) => {
            void _b;
            return rest;
          });
        return { items };
      }),

    addNumber: (businessId, { label }) =>
      respond(() => {
        requireMember(businessId, "connection:manage");
        const clean = label.trim();
        if (!clean || clean.length > 40) throw badRequest("label: Name this number, e.g. Sales line (40 characters max)");
        const row = { id: newId("num"), businessId, label: clean, phone: null, status: "WAITING_QR" as const, provider: "BAILEYS" as const, connectedAt: null };
        db().numbers.push(row);
        const { businessId: _b, ...rest } = row;
        void _b;
        return rest;
      }),
  };
}
