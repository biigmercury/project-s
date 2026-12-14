import { buildV2Tables, type V2Tables } from "./seed-v2";
import type {
  AutomationMode,
  BusinessSettings,
  ConnectionStatus,
  Direction,
  EventType,
  LeadStatus,
  Role,
  SendState,
  SenderType,
} from "../types";

/**
 * Mock data for local development and demos, shaped like the backend's tables.
 * Skillboost is the pilot workspace (the founder's course replies, sent exactly
 * as written); "Isolation Test Business" mirrors the backend seed's second
 * tenant for checking data isolation. People and numbers are fictional.
 */

export interface MockUser {
  id: string;
  name: string;
  email: string;
  /** Mock only: every demo account uses DEMO_PASSWORD. */
  password: string;
  /** Seeded demo accounts have seen the tour; new sign-ups and invitees start at null. */
  tourCompletedAt?: string | null;
}

export const DEMO_PASSWORD = "skillboost1";

export interface LeadRow {
  id: string;
  businessId: string;
  name: string | null;
  profileName: string | null;
  phone: string | null;
  source: string | null;
  status: LeadStatus;
  statusSetById: string | null;
  statusSetByAutomation: boolean;
  statusSetAt: string | null;
  assigneeId: string | null;
  followUpDueAt: string | null;
  notes: string | null;
  interests: string[];
  firstContactAt: string;
  lastMessageAt: string | null;
  /** Frontend-only demo photo (the backend has no photo field yet). */
  avatarUrl: string | null;
}

export interface ConversationRow {
  id: string;
  businessId: string;
  leadId: string;
  mode: AutomationMode;
  handoffReason: string | null;
  modeChangedAt: string | null;
  takenOverById: string | null;
  closedAt: string | null;
  lastMessageAt: string | null;
}

export interface MessageRow {
  id: string;
  businessId: string;
  conversationId: string;
  direction: Direction;
  senderType: SenderType;
  sentById: string | null;
  text: string;
  messageType: string;
  sendState: SendState;
  error: string | null;
  createdAt: string;
}

export interface EventRow {
  id: string;
  conversationId: string;
  type: EventType;
  actorId: string | null;
  detail: string | null;
  createdAt: string;
}

export interface ReplyRow {
  id: string;
  businessId: string;
  title: string;
  body: string;
  menuLabel: string;
  menuOrder: number;
  priority: number;
  active: boolean;
  keywords: string[];
  updatedAt: string;
}

export interface ReplyLogRow {
  id: string;
  businessId: string;
  conversationId: string;
  messageId: string | null;
  kind: "REPLY" | "MENU" | "HANDOFF" | "AFTER_HOURS";
  replyId: string | null;
  unmatched: boolean;
  createdAt: string;
}

export interface ConnectionRow {
  businessId: string;
  status: ConnectionStatus;
  phone: string | null;
  connectedAt: string | null;
  lastError: string | null;
}

export interface MembershipRow {
  userId: string;
  businessId: string;
  role: Role;
  /** Custom roles only: the role record. */
  roleId?: string;
  /** Invited but not yet accepted. */
  invited?: boolean;
  createdAt: string;
}

export interface MockDb extends V2Tables {
  users: MockUser[];
  businesses: { id: string; name: string; slug: string }[];
  memberships: MembershipRow[];
  leads: LeadRow[];
  conversations: ConversationRow[];
  messages: MessageRow[];
  events: EventRow[];
  replies: ReplyRow[];
  replyLogs: ReplyLogRow[];
  settings: BusinessSettings[];
  connections: ConnectionRow[];
}

export const USERS = {
  amara: { id: "usr_amara", name: "Amara Okafor", email: "amara@example.com", password: DEMO_PASSWORD },
  tunde: { id: "usr_tunde", name: "Tunde Bello", email: "tunde@example.com", password: DEMO_PASSWORD },
  chidi: { id: "usr_chidi", name: "Chidi Eze", email: "chidi@example.com", password: DEMO_PASSWORD },
  ngozi: { id: "usr_ngozi", name: "Ngozi Adeyemi", email: "ngozi@example.com", password: DEMO_PASSWORD },
  bisi: { id: "usr_bisi", name: "Bisi Lawal", email: "bisi@example.com", password: DEMO_PASSWORD },
} satisfies Record<string, MockUser>;

export const BIZ_SKILLBOOST = "biz_skillboost";
export const BIZ_ISOLATION = "biz_isolation";

/** Backend schema defaults (prisma BusinessSettings). */
export function defaultSettings(businessId: string, updatedAt: string): BusinessSettings {
  const weekday = { open: "09:00", close: "17:00" };
  return {
    businessId,
    autoReplyEnabled: true,
    welcomeMenuIntro: "Hi, thanks for reaching out. Reply with a number to learn more:",
    handoffMessage: "Thanks for your message. A member of our team will get back to you shortly.",
    handoffKeywords: ["agent", "human", "person", "speak to someone", "customer care", "payment", "i have paid", "i've paid", "refund"],
    optOutKeywords: ["stop", "unsubscribe"],
    greetingKeywords: ["hi", "hello", "hey", "good morning", "good afternoon", "good evening"],
    replyCooldownMinutes: 60,
    groupingDelaySeconds: 5,
    maxRepliesPerMessage: 3,
    messageRetentionDays: 90,
    businessHoursEnabled: false,
    timezone: "Africa/Lagos",
    businessHours: { mon: weekday, tue: weekday, wed: weekday, thu: weekday, fri: weekday, sat: null, sun: null },
    afterHoursMode: "REPLIES_CONTINUE",
    afterHoursMessage: "Thanks for your message. We're currently closed and will get back to you during business hours.",
    sourceRules: [
      { phrase: "instagram", source: "Instagram" },
      { phrase: "saw your ad", source: "Facebook ad" },
    ],
    updatedAt,
  };
}

// ---------------------------------------------------------------------------
// Skillboost reply library: the founder's text, exactly as written
// (backend/prisma/seed-data/skillboost.ts).
// ---------------------------------------------------------------------------

interface ReplySpec {
  key: string;
  title: string;
  menuLabel: string;
  keywords: string[];
  body: string;
}

const SKILLBOOST_REPLIES: ReplySpec[] = [
  {
    key: "data",
    title: "Data Analytics Training",
    menuLabel: "Data Analytics",
    keywords: ["data analytics", "data analysis", "data analyst", "analytics", "power bi", "powerbi"],
    body: `*Hi, thanks for your interest in our Data Analytics Training.*

*Duration:* 6 Weeks

*Cost: N70,000*

*Bonus:* 2 Foreign Internships + Mentorship + Free Unlimited Internet + Job Links, etc.

*Tools You’ll Learn:* Excel, PowerBi and AI

*Link to Learn More and Register:*
https://skillboostafrica.com/data`,
  },
  {
    key: "cybersecurity",
    title: "Cybersecurity Training",
    menuLabel: "Cybersecurity",
    keywords: ["cybersecurity", "cyber security", "cyber", "ethical hacking", "hacking"],
    body: `*Hi, thanks for your interest in our Cybersecurity Training.*

*Duration:* 10 Weeks

*Cost: N150,000*

*Bonus:* 3 Foreign Internships + Mentorship + Free Unlimited Internet + Job Links, etc.

*Link to Learn More and Register:*
https://skillboostafrica.com/cybersecurity`,
  },
  {
    key: "ai-automation",
    title: "AI Automation Training",
    menuLabel: "AI Automation",
    keywords: ["ai automation", "automation", "n8n", "make com"],
    body: `*Hi, thanks for your interest in our AI Automation Training.*

*Duration:* 6 Weeks

*Cost: N100,000*

*Bonus:* 2 Internships + Mentorship + Free Unlimited Internet + Job Links, etc.

*Tools You’ll Learn:* N8N and Make

*Link to Learn More and Register:*
https://skillboostafrica.com/ai-automation`,
  },
  {
    key: "web",
    title: "Web Development Training",
    menuLabel: "Web Development",
    keywords: ["web development", "web developer", "web dev", "website", "frontend", "front end", "web design"],
    body: `*Hi, thanks for your interest in our Web Development Training.*

*Duration:* 10 Weeks

*Cost: N100,000*

*Bonus:* 2 Foreign Internships + Mentorship + Free Unlimited Internet + Job Links, etc.

*Link to Learn More and Register:*
https://skillboostafrica.com/fed`,
  },
  {
    key: "basic-computer",
    title: "Basic Computer Training",
    menuLabel: "Basic Computer Training",
    keywords: [
      "basic computer",
      "computer training",
      "computer appreciation",
      "computer basics",
      "computer course",
      "ms word",
      "microsoft word",
      "typing",
    ],
    body: `*Hi, thanks for your interest in our Basic Computer Training Course. The duration of the training is 2 weeks.*

*Fee:* N25,000

*Tools you will Learn:* Microsoft Word, Excel, PowerPoint, Internet, AI and Typing.

*Click Here To REGISTER:* https://skillboostafrica.com/ca`,
  },
];

const ISOLATION_REPLIES: ReplySpec[] = [
  {
    key: "hours",
    title: "Opening Hours",
    menuLabel: "Opening hours",
    keywords: ["opening hours", "open"],
    body: "We are open Monday to Friday, 9am to 5pm.",
  },
];

// ---------------------------------------------------------------------------
// Conversations
// ---------------------------------------------------------------------------

type Step =
  | { customer: string; at: number }
  | { reply: string; at: number; failed?: string } // auto-reply from the library (by key)
  | { menu: true; at: number; unmatched?: boolean }
  | { handoff: string; at: number; unmatched?: boolean } // reason; the handoff message is sent
  | { staff: string; by: MockUser; at: number }
  | { event: EventType; by?: MockUser; detail?: string; at: number };

interface LeadSpec {
  key: string;
  businessId: string;
  name: string | null;
  profileName: string | null;
  phone: string;
  photo?: string;
  source?: string;
  status: LeadStatus;
  statusSetBy?: MockUser | "automation";
  assignee?: MockUser;
  followUpInMinutes?: number;
  notes?: string;
  /** Final automation state. */
  mode?: AutomationMode;
  takenOverBy?: MockUser;
  closed?: boolean;
  steps: Step[];
}

const { amara, tunde } = USERS;
const H = 60;
const D = 24 * H;

const LEADS: LeadSpec[] = [
  {
    key: "ifeoma",
    businessId: BIZ_SKILLBOOST,
    name: "Ifeoma Nwosu",
    profileName: "Ifeoma",
    phone: "2348030000101",
    photo: "ifeoma",
    source: "Instagram",
    status: "ENGAGED",
    mode: "NEEDS_PERSON",
    steps: [
      { customer: "Hello! Can I get more info on your Data Analytics Training? How Do I Register?", at: 52 },
      { reply: "data", at: 52 },
      { customer: "I have paid for the data analytics class. How do I confirm my spot?", at: 9 },
      { handoff: 'Asked about "i have paid"', at: 9 },
    ],
  },
  {
    key: "kemi",
    businessId: BIZ_SKILLBOOST,
    name: "Kemi Lawal",
    profileName: "Kemz",
    phone: "2348030000102",
    photo: "kemi",
    status: "ENGAGED",
    assignee: tunde,
    mode: "NEEDS_PERSON",
    steps: [
      { customer: "Good evening, I want to learn cyber security", at: 3 * H },
      { reply: "cybersecurity", at: 3 * H },
      { customer: "Are there weekend classes? I'd like to speak to someone please", at: 24 },
      { handoff: 'Asked about "speak to someone"', at: 24 },
    ],
  },
  {
    key: "yusuf",
    businessId: BIZ_SKILLBOOST,
    name: "Yusuf Danladi",
    profileName: "Yusuf D",
    phone: "2348030000103",
    photo: "yusuf",
    source: "Facebook ad",
    status: "FOLLOW_UP",
    statusSetBy: tunde,
    assignee: tunde,
    followUpInMinutes: 4 * H,
    notes: "Wants to pay for Web Development in two instalments. Confirm with Amara and call back.",
    mode: "HUMAN",
    takenOverBy: tunde,
    steps: [
      { customer: "I saw your ad. How much is the web development course?", at: 5 * H },
      { reply: "web", at: 5 * H },
      { customer: "Can I pay half now and half later? I'd like to talk to a person about it", at: 4 * H + 30 },
      { handoff: 'Asked about "person"', at: 4 * H + 30 },
      { event: "TAKEN_OVER", by: tunde, at: 4 * H + 10 },
      { staff: "Hi Yusuf, Tunde here. Let me confirm the instalment plan and get back to you today.", by: tunde, at: 4 * H + 5 },
      { event: "STATUS_CHANGED", by: tunde, detail: "ENGAGED -> FOLLOW_UP", at: 4 * H },
      { customer: "Okay, thank you", at: 4 * H - 5 },
    ],
  },
  {
    key: "ngozi",
    businessId: BIZ_SKILLBOOST,
    name: "Ngozi Adeyemi",
    profileName: "Ngozi A.",
    phone: "2348030000104",
    photo: "ngozi",
    status: "ENGAGED",
    steps: [
      { customer: "Hi", at: 70 },
      { menu: true, at: 70 },
      { customer: "3", at: 66 },
      { reply: "ai-automation", at: 66 },
    ],
  },
  {
    key: "anon",
    businessId: BIZ_SKILLBOOST,
    name: null,
    profileName: null,
    phone: "2348030000105",
    status: "NEW",
    steps: [
      { customer: "How much is the basic computer course?", at: 2 * H },
      { reply: "basic-computer", at: 2 * H },
    ],
  },
  {
    key: "emeka",
    businessId: BIZ_SKILLBOOST,
    name: "Emeka Obi",
    profileName: "Emeka",
    phone: "2348030000106",
    photo: "emeka",
    status: "FOLLOW_UP",
    statusSetBy: amara,
    assignee: amara,
    followUpInMinutes: D + 2 * H,
    notes: "Interested in both AI Automation and Web Development. Send the combined price.",
    steps: [
      { customer: "Do you teach n8n automation and also web dev?", at: D + 3 * H },
      { reply: "ai-automation", at: D + 3 * H },
      { reply: "web", at: D + 3 * H },
      { event: "STATUS_CHANGED", by: amara, detail: "ENGAGED -> FOLLOW_UP", at: D + 2 * H },
    ],
  },
  {
    key: "funke",
    businessId: BIZ_SKILLBOOST,
    name: "Funke Adebayo",
    profileName: "Funke",
    phone: "2348030000107",
    photo: "funke",
    status: "FOLLOW_UP",
    statusSetBy: tunde,
    assignee: tunde,
    followUpInMinutes: -(D + 3 * H), // due yesterday: overdue
    notes: "Asked to be reminded when the next Data Analytics cohort starts.",
    steps: [
      { customer: "When does the next data analysis class start?", at: 3 * D },
      { reply: "data", at: 3 * D },
      { event: "STATUS_CHANGED", by: tunde, detail: "ENGAGED -> FOLLOW_UP", at: 3 * D - 30 },
    ],
  },
  {
    key: "seyi",
    businessId: BIZ_SKILLBOOST,
    name: "Seyi Ogunleye",
    profileName: "Seyi",
    phone: "2348030000108",
    photo: "seyi",
    status: "NEW",
    steps: [
      { customer: "Please send details of the cybersecurity training", at: 35 },
      { reply: "cybersecurity", at: 35, failed: "WhatsApp connection dropped while sending" },
    ],
  },
  {
    key: "bola",
    businessId: BIZ_SKILLBOOST,
    name: "Bola Ahmed",
    profileName: "Bola",
    phone: "2348030000109",
    photo: "bola",
    status: "CONVERTED",
    statusSetBy: amara,
    assignee: amara,
    steps: [
      { customer: "Hello, is the web development class still open?", at: 2 * D },
      { reply: "web", at: 2 * D },
      { customer: "I've registered on the website. Thank you!", at: D + 5 * H },
      { event: "STATUS_CHANGED", by: amara, detail: "ENGAGED -> CONVERTED", at: D + 4 * H },
    ],
  },
  {
    key: "halima",
    businessId: BIZ_SKILLBOOST,
    name: "Halima Musa",
    profileName: "Halima",
    phone: "2348030000110",
    photo: "halima",
    status: "LOST",
    statusSetBy: amara,
    steps: [
      { customer: "How much is the cybersecurity course?", at: 6 * D },
      { reply: "cybersecurity", at: 6 * D },
      { customer: "That's above my budget for now", at: 6 * D - 20 },
      { event: "STATUS_CHANGED", by: amara, detail: "ENGAGED -> LOST", at: 5 * D },
    ],
  },
  {
    key: "grace",
    businessId: BIZ_SKILLBOOST,
    name: "Grace Etim",
    profileName: "Grace",
    phone: "2348030000111",
    photo: "grace",
    status: "OPTED_OUT",
    statusSetBy: "automation",
    steps: [
      { customer: "Tell me about the typing class", at: 8 * D },
      { reply: "basic-computer", at: 8 * D },
      { customer: "stop", at: 7 * D },
      { event: "OPTED_OUT", detail: 'Sent "stop"', at: 7 * D },
    ],
  },
  {
    key: "dayo",
    businessId: BIZ_SKILLBOOST,
    name: "Dayo Martins",
    profileName: "Dayo",
    phone: "2348030000112",
    photo: "kola_dayo",
    status: "ENGAGED",
    closed: true,
    steps: [
      { customer: "Do you have a computer training for beginners?", at: 4 * D },
      { reply: "basic-computer", at: 4 * D },
      { customer: "Great, I'll register next month", at: 4 * D - 15 },
      { event: "CLOSED", by: amara, at: 3 * D },
    ],
  },
  {
    key: "zainab",
    businessId: BIZ_SKILLBOOST,
    name: "Zainab Bello",
    profileName: "Zainab",
    phone: "2348030000113",
    photo: "kola_zainab",
    status: "NEW",
    steps: [
      { customer: "Do you teach graphic design?", at: 18 },
      { menu: true, at: 18, unmatched: true },
    ],
  },
  {
    key: "tobi",
    businessId: BIZ_SKILLBOOST,
    name: "Tobi Akin",
    profileName: "Tobi",
    phone: "2348030000114",
    photo: "kola_tobi",
    status: "NEW",
    steps: [
      { customer: "Is there a UI/UX class?", at: 6 * H },
      { menu: true, at: 6 * H, unmatched: true },
      { customer: "Product design I mean", at: 6 * H - 4 },
      { handoff: "Message not understood after the menu was sent", at: 6 * H - 4, unmatched: true },
      { event: "RESUMED", by: tunde, at: 5 * H },
    ],
  },
  {
    key: "iso_chinedu",
    businessId: BIZ_ISOLATION,
    name: "Chinedu Okeke",
    profileName: "Chinedu",
    phone: "2348030000201",
    status: "NEW",
    steps: [
      { customer: "What are your opening hours?", at: 90 },
      { reply: "hours", at: 90 },
    ],
  },
];

export function buildSeed(now: number = Date.now()): MockDb {
  const at = (minutesAgo: number) => new Date(now - minutesAgo * 60_000).toISOString();

  const replies: ReplyRow[] = [];
  const addReplies = (businessId: string, specs: ReplySpec[]) =>
    specs.forEach((r, i) =>
      replies.push({
        id: `rep_${r.key}`,
        businessId,
        title: r.title,
        body: r.body,
        menuLabel: r.menuLabel,
        menuOrder: i + 1,
        priority: 0,
        active: true,
        keywords: [...r.keywords].sort(),
        updatedAt: at(10 * D),
      }),
    );
  addReplies(BIZ_SKILLBOOST, SKILLBOOST_REPLIES);
  addReplies(BIZ_ISOLATION, ISOLATION_REPLIES);

  const settings = [defaultSettings(BIZ_SKILLBOOST, at(10 * D)), defaultSettings(BIZ_ISOLATION, at(10 * D))];
  const settingsFor = (businessId: string) => settings.find((s) => s.businessId === businessId)!;

  const leads: LeadRow[] = [];
  const conversations: ConversationRow[] = [];
  const messages: MessageRow[] = [];
  const events: EventRow[] = [];
  const replyLogs: ReplyLogRow[] = [];

  for (const spec of LEADS) {
    const leadId = `lead_${spec.key}`;
    const conversationId = `conv_${spec.key}`;
    const interests = new Set<string>();
    let seq = 0;
    let lastAt = Infinity;
    let lastCustomerMessageId: string | null = null;
    let handoffReason: string | null = null;
    let modeChangedMinutes: number | null = null;

    const pushMessage = (m: Omit<MessageRow, "id" | "businessId" | "conversationId" | "messageType">) => {
      const id = `msg_${spec.key}_${seq++}`;
      messages.push({ id, businessId: spec.businessId, conversationId, messageType: "text", ...m });
      return id;
    };

    for (const step of spec.steps) {
      lastAt = Math.min(lastAt, step.at);
      if ("customer" in step) {
        lastCustomerMessageId = pushMessage({
          direction: "INBOUND",
          senderType: "CUSTOMER",
          sentById: null,
          text: step.customer,
          sendState: "RECEIVED",
          error: null,
          createdAt: at(step.at),
        });
      } else if ("reply" in step) {
        const reply = replies.find((r) => r.id === `rep_${step.reply}`)!;
        interests.add(reply.title);
        pushMessage({
          direction: "OUTBOUND",
          senderType: "AUTOMATION",
          sentById: null,
          text: reply.body,
          sendState: step.failed ? "FAILED" : "SENT",
          error: step.failed ?? null,
          createdAt: at(step.at - 0.1),
        });
        replyLogs.push({
          id: `log_${spec.key}_${seq}`,
          businessId: spec.businessId,
          conversationId,
          messageId: lastCustomerMessageId,
          kind: "REPLY",
          replyId: reply.id,
          unmatched: false,
          createdAt: at(step.at - 0.1),
        });
      } else if ("menu" in step) {
        const s = settingsFor(spec.businessId);
        const menu = replies
          .filter((r) => r.businessId === spec.businessId)
          .map((r, i) => `${i + 1}. ${r.menuLabel}`);
        pushMessage({
          direction: "OUTBOUND",
          senderType: "AUTOMATION",
          sentById: null,
          text: [s.welcomeMenuIntro, "", ...menu].join("\n"),
          sendState: "SENT",
          error: null,
          createdAt: at(step.at - 0.1),
        });
        replyLogs.push({
          id: `log_${spec.key}_${seq}`,
          businessId: spec.businessId,
          conversationId,
          messageId: lastCustomerMessageId,
          kind: "MENU",
          replyId: null,
          unmatched: Boolean(step.unmatched),
          createdAt: at(step.at - 0.1),
        });
      } else if ("handoff" in step) {
        pushMessage({
          direction: "OUTBOUND",
          senderType: "AUTOMATION",
          sentById: null,
          text: settingsFor(spec.businessId).handoffMessage,
          sendState: "SENT",
          error: null,
          createdAt: at(step.at - 0.1),
        });
        events.push({
          id: `evt_${spec.key}_${seq++}`,
          conversationId,
          type: "HANDOFF_REQUESTED",
          actorId: null,
          detail: step.handoff,
          createdAt: at(step.at - 0.15),
        });
        replyLogs.push({
          id: `log_${spec.key}_${seq}`,
          businessId: spec.businessId,
          conversationId,
          messageId: lastCustomerMessageId,
          kind: "HANDOFF",
          replyId: null,
          unmatched: Boolean(step.unmatched),
          createdAt: at(step.at - 0.1),
        });
        handoffReason = step.handoff;
        modeChangedMinutes = step.at;
      } else if ("staff" in step) {
        pushMessage({
          direction: "OUTBOUND",
          senderType: "USER",
          sentById: step.by.id,
          text: step.staff,
          sendState: "SENT",
          error: null,
          createdAt: at(step.at),
        });
      } else {
        events.push({
          id: `evt_${spec.key}_${seq++}`,
          conversationId,
          type: step.event,
          actorId: step.by?.id ?? null,
          detail: step.detail ?? null,
          createdAt: at(step.at),
        });
        if (step.event === "TAKEN_OVER" || step.event === "RESUMED") modeChangedMinutes = step.at;
      }
    }

    const statusSetBy = spec.statusSetBy === "automation" ? null : (spec.statusSetBy ?? null);
    const firstAt = Math.max(...spec.steps.map((s) => s.at));
    leads.push({
      id: leadId,
      businessId: spec.businessId,
      name: spec.name,
      profileName: spec.profileName,
      phone: spec.phone,
      source: spec.source ?? null,
      status: spec.status,
      statusSetById: statusSetBy?.id ?? null,
      statusSetByAutomation: spec.statusSetBy === "automation",
      statusSetAt: spec.statusSetBy ? at(lastAt) : null,
      assigneeId: spec.assignee?.id ?? null,
      followUpDueAt: spec.followUpInMinutes !== undefined ? at(-spec.followUpInMinutes) : null,
      notes: spec.notes ?? null,
      interests: [...interests],
      firstContactAt: at(firstAt),
      lastMessageAt: at(lastAt),
      avatarUrl: spec.photo ? `/avatars/${spec.photo}.webp` : null,
    });

    const mode = spec.mode ?? "AUTO";
    conversations.push({
      id: conversationId,
      businessId: spec.businessId,
      leadId,
      mode,
      handoffReason: mode === "AUTO" ? null : handoffReason,
      modeChangedAt: modeChangedMinutes !== null ? at(modeChangedMinutes) : null,
      takenOverById: spec.takenOverBy?.id ?? null,
      closedAt: spec.closed ? at(lastAt) : null,
      lastMessageAt: at(lastAt),
    });
  }

  return {
    ...buildV2Tables({ leads, conversations, at, D }),
    users: Object.values(USERS),
    businesses: [
      { id: BIZ_SKILLBOOST, name: "Skillboost", slug: "skillboost" },
      { id: BIZ_ISOLATION, name: "Isolation Test Business", slug: "isolation-test" },
    ],
    memberships: [
      { userId: USERS.amara.id, businessId: BIZ_SKILLBOOST, role: "OWNER", createdAt: at(30 * D) },
      { userId: USERS.tunde.id, businessId: BIZ_SKILLBOOST, role: "STAFF", createdAt: at(20 * D) },
      { userId: USERS.chidi.id, businessId: BIZ_ISOLATION, role: "OWNER", createdAt: at(30 * D) },
      { userId: USERS.amara.id, businessId: BIZ_ISOLATION, role: "STAFF", createdAt: at(15 * D) },
      { userId: USERS.ngozi.id, businessId: BIZ_SKILLBOOST, role: "MANAGER", createdAt: at(25 * D) },
      { userId: USERS.bisi.id, businessId: BIZ_SKILLBOOST, role: "CUSTOM", roleId: "role_hr", createdAt: at(10 * D) },
    ],
    leads,
    conversations,
    messages,
    events,
    replies,
    replyLogs,
    settings,
    connections: [
      { businessId: BIZ_SKILLBOOST, status: "CONNECTED", phone: "2348090000000", connectedAt: at(3 * D), lastError: null },
      { businessId: BIZ_ISOLATION, status: "DISCONNECTED", phone: null, connectedAt: null, lastError: null },
    ],
  };
}
