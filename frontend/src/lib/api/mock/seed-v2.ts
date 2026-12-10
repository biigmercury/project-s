import type {
  BroadcastState,
  CancelReason,
  ChatSync,
  ConnectionStatus,
  CostCategory,
  LeadStatus,
  NotificationSettings,
  NotificationType,
  OptInStatus,
  Role,
  ScheduledState,
} from "../types";
import type { ConversationRow, LeadRow } from "./seed";

/**
 * Mock tables for the v2 features (PRD v4): roles, invites, notifications,
 * contacts and lists, chat sync, scheduled follow-ups, broadcasts, billing and
 * extra WhatsApp numbers. Shapes follow the API agreed in the build plan.
 */

export interface RoleRow {
  id: string;
  businessId: string;
  name: string;
  permissions: string[];
  createdAt: string;
}

export interface InviteRow {
  token: string;
  businessId: string;
  userId: string;
  email: string;
  role: Role;
  roleId?: string;
  invitedById: string;
  createdAt: string;
}

export interface NotificationRow {
  id: string;
  businessId: string;
  userId: string;
  type: NotificationType;
  conversationId: string | null;
  text: string;
  createdAt: string;
  readAt: string | null;
}

export interface NotificationSettingsRow extends NotificationSettings {
  userId: string;
  businessId: string;
}

export interface ListRow {
  id: string;
  businessId: string;
  name: string;
  createdAt: string;
}

export interface OptInRow {
  leadId: string;
  status: OptInStatus;
  source: string | null;
}

export interface PendingImport {
  importId: string;
  businessId: string;
  rows: { name: string | null; phone: string; status: "NEW" | "DUPLICATE" | "INVALID"; reason?: string }[];
}

export interface ReviewRow {
  businessId: string;
  leadId: string;
  suggestedStatus: LeadStatus;
  confidence: number;
}

export interface ScheduledRow {
  id: string;
  businessId: string;
  leadId: string;
  text: string;
  sendAt: string;
  state: ScheduledState;
  cancelReason: CancelReason | null;
  createdById: string | null;
  createdAt: string;
}

export interface BroadcastRow {
  id: string;
  businessId: string;
  name: string;
  text: string;
  templateName: string | null;
  listId: string | null;
  state: BroadcastState;
  scheduledAt: string | null;
  startedAt: string | null;
  finishedAt: string | null;
  counts: { total: number; sent: number; delivered: number; read: number; replied: number; failed: number };
  costMinor: number;
  createdById: string | null;
  createdAt: string;
}

export interface BillingRow {
  businessId: string;
  limitMinor: number | null;
  limitAction: "WARN" | "BLOCK";
}

export interface UsageRow {
  businessId: string;
  date: string;
  category: CostCategory;
  messages: number;
}

export interface NumberRow {
  id: string;
  businessId: string;
  label: string;
  phone: string | null;
  status: ConnectionStatus;
  provider: "BAILEYS" | "CLOUD_API";
  connectedAt: string | null;
}

export interface PendingSignup {
  email: string;
  name: string;
  businessName: string;
  password: string;
  code: string;
}

export interface V2Tables {
  roles: RoleRow[];
  invites: InviteRow[];
  notifications: NotificationRow[];
  notificationSettings: NotificationSettingsRow[];
  pushSubscriptions: { userId: string; endpoint: string }[];
  lists: ListRow[];
  listMembers: { listId: string; leadId: string }[];
  optIns: OptInRow[];
  imports: PendingImport[];
  syncs: (ChatSync & { businessId: string })[];
  review: ReviewRow[];
  scheduled: ScheduledRow[];
  broadcasts: BroadcastRow[];
  billing: BillingRow[];
  usage: UsageRow[];
  numbers: NumberRow[];
  pendingSignups: PendingSignup[];
  resetTokens: { token: string; email: string }[];
}

/** Demo prices in kobo per message. Final rates come from Meta's price list. */
export const PRICES: { category: CostCategory; unitMinor: number; note: string }[] = [
  { category: "AUTO_REPLY", unitMinor: 0, note: "Free inside the 24-hour window after the customer writes" },
  { category: "STAFF_REPLY", unitMinor: 0, note: "Free inside the 24-hour window after the customer writes" },
  { category: "FOLLOW_UP", unitMinor: 1_200, note: "Utility template, sent after the 24-hour window" },
  { category: "BROADCAST", unitMinor: 5_800, note: "Marketing template, per delivered message" },
  { category: "TEMPLATE", unitMinor: 1_200, note: "Any other approved template" },
];

const SKILLBOOST = "biz_skillboost";
const ISOLATION = "biz_isolation";
const STAFF_IDS = ["usr_amara", "usr_tunde", "usr_ngozi", "usr_bisi"];

export function buildV2Tables({
  leads,
  conversations,
  at,
  D,
}: {
  leads: LeadRow[];
  conversations: ConversationRow[];
  at: (minutesAgo: number) => string;
  D: number;
}): V2Tables {
  const skillLeads = leads.filter((l) => l.businessId === SKILLBOOST);

  const optIns: OptInRow[] = leads.map((l) => ({
    leadId: l.id,
    status: l.status === "OPTED_OUT" ? "OPTED_OUT" : "OPTED_IN",
    source: l.status === "OPTED_OUT" ? "Sent STOP" : "Messaged first",
  }));

  const lists: ListRow[] = [
    { id: "lst_insta", businessId: SKILLBOOST, name: "Instagram ad, November", createdAt: at(12 * D) },
    { id: "lst_past", businessId: SKILLBOOST, name: "Past students", createdAt: at(40 * D) },
  ];
  const listMembers = [
    ...skillLeads.filter((l) => l.source === "Instagram").map((l) => ({ listId: "lst_insta", leadId: l.id })),
    ...skillLeads.filter((l) => l.status === "CONVERTED").map((l) => ({ listId: "lst_past", leadId: l.id })),
  ];

  const needsPerson = conversations.filter((c) => c.businessId === SKILLBOOST && c.mode === "NEEDS_PERSON");
  const notifications: NotificationRow[] = needsPerson.flatMap((c, i) => {
    const lead = leads.find((l) => l.id === c.leadId)!;
    const name = lead.name ?? lead.profileName ?? lead.phone ?? "A customer";
    return STAFF_IDS.map((userId) => ({
      id: `ntf_${c.id}_${userId}`,
      businessId: SKILLBOOST,
      userId,
      type: "NEEDS_PERSON" as const,
      conversationId: c.id,
      text: `${name} needs a person${c.handoffReason ? `: ${c.handoffReason}` : ""}`,
      createdAt: c.modeChangedAt ?? at(10 + i * 7),
      readAt: null,
    }));
  });

  // 30 days of usage for the billing page.
  const usage: UsageRow[] = [];
  for (let day = 0; day < 30; day++) {
    const date = at(day * D).slice(0, 10);
    const wave = Math.round(40 + 25 * Math.sin(day / 3));
    usage.push(
      { businessId: SKILLBOOST, date, category: "AUTO_REPLY", messages: wave * 3 },
      { businessId: SKILLBOOST, date, category: "STAFF_REPLY", messages: Math.round(wave / 2) },
      { businessId: SKILLBOOST, date, category: "FOLLOW_UP", messages: day % 2 === 0 ? 6 + (day % 5) : 2 },
    );
    if (day === 4 || day === 18) usage.push({ businessId: SKILLBOOST, date, category: "BROADCAST", messages: day === 4 ? 412 : 286 });
  }

  const followUpLeads = skillLeads.filter((l) => l.status === "FOLLOW_UP" || l.status === "ENGAGED").slice(0, 3);
  const scheduled: ScheduledRow[] = followUpLeads.map((l, i) => ({
    id: `sch_seed_${i}`,
    businessId: SKILLBOOST,
    leadId: l.id,
    text: "Hi! Just checking in on the course you asked about. Spaces for the next class are still open. Reply STOP to stop these messages.",
    sendAt: new Date(Date.now() + (i + 1) * 2 * D * 60_000).toISOString(),
    state: "SCHEDULED",
    cancelReason: null,
    createdById: "usr_amara",
    createdAt: at(D),
  }));

  const broadcasts: BroadcastRow[] = [
    {
      id: "brd_dec",
      businessId: SKILLBOOST,
      name: "December cohort open",
      text: "Hello! Registration for the December data analysis cohort is open. Reply 1 to see the course outline. Reply STOP to stop these messages.",
      templateName: "december_cohort",
      listId: "lst_insta",
      state: "DONE",
      scheduledAt: null,
      startedAt: at(4 * D),
      finishedAt: at(4 * D - 50),
      counts: { total: 412, sent: 409, delivered: 398, read: 301, replied: 57, failed: 3 },
      costMinor: 398 * 5_800,
      createdById: "usr_amara",
      createdAt: at(4 * D + 20),
    },
    {
      id: "brd_nov",
      businessId: SKILLBOOST,
      name: "Past students: referral offer",
      text: "Thanks for learning with Skillboost! Refer a friend this month and both of you get 10% off. Reply STOP to stop these messages.",
      templateName: "referral_offer",
      listId: "lst_past",
      state: "DONE",
      scheduledAt: null,
      startedAt: at(18 * D),
      finishedAt: at(18 * D - 35),
      counts: { total: 286, sent: 286, delivered: 280, read: 190, replied: 22, failed: 0 },
      costMinor: 280 * 5_800,
      createdById: "usr_ngozi",
      createdAt: at(18 * D + 30),
    },
  ];

  return {
    roles: [
      {
        id: "role_hr",
        businessId: SKILLBOOST,
        name: "HR",
        permissions: ["followup:view", "lead:export", "insights:view", "replies:view"],
        createdAt: at(11 * D),
      },
    ],
    invites: [],
    notifications,
    notificationSettings: [],
    pushSubscriptions: [],
    lists,
    listMembers,
    optIns,
    imports: [],
    syncs: [
      {
        businessId: SKILLBOOST,
        status: "DONE",
        sortMode: "AUTOMATIC",
        consentAt: at(3 * D),
        chatsFound: skillLeads.length,
        chatsSorted: skillLeads.length - 2,
        needsReview: 2,
        startedAt: at(3 * D),
        finishedAt: at(3 * D - 6),
      },
      {
        businessId: ISOLATION,
        status: "NOT_STARTED",
        sortMode: null,
        consentAt: null,
        chatsFound: 0,
        chatsSorted: 0,
        needsReview: 0,
        startedAt: null,
        finishedAt: null,
      },
    ],
    review: skillLeads.slice(-2).map((l, i) => ({
      businessId: SKILLBOOST,
      leadId: l.id,
      suggestedStatus: i === 0 ? "ENGAGED" : "LOST",
      confidence: i === 0 ? 0.58 : 0.44,
    })),
    scheduled,
    broadcasts,
    billing: [
      { businessId: SKILLBOOST, limitMinor: 10_000_000, limitAction: "WARN" },
      { businessId: ISOLATION, limitMinor: null, limitAction: "WARN" },
    ],
    usage,
    numbers: [
      {
        id: "num_main",
        businessId: SKILLBOOST,
        label: "Main line",
        phone: "2348090000000",
        status: "CONNECTED",
        provider: "BAILEYS",
        connectedAt: at(3 * D),
      },
    ],
    pendingSignups: [],
    resetTokens: [],
  };
}

export const DEFAULT_NOTIFICATION_SETTINGS: NotificationSettings = {
  needsPerson: true,
  handedBack: true,
  broadcastDone: true,
  sound: true,
};
