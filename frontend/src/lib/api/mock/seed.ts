import type {
  BusinessContext,
  Conversation,
  HandoffEvent,
  HandoffReason,
  Lead,
  LeadStatus,
  Message,
  Role,
  UserSummary,
} from "../types";

/**
 * Mock tenants, users and conversations for local development and demos.
 * Two businesses exist so tenant isolation (FR-02) can be exercised in the UI.
 * All names and numbers are fictional.
 */

export interface MockUser extends UserSummary {
  email: string;
}

export interface MockBusiness {
  id: string;
  name: string;
}

export interface MockMembership {
  userId: string;
  businessId: string;
  role: Role;
}

export interface MockDb {
  users: MockUser[];
  businesses: MockBusiness[];
  memberships: MockMembership[];
  leads: Lead[];
  conversations: Conversation[];
  messages: Message[];
  handoffEvents: HandoffEvent[];
  businessContexts: BusinessContext[];
}

export const USERS = {
  amara: { id: "usr_amara", name: "Amara Okafor", email: "amara@example.com" },
  tunde: { id: "usr_tunde", name: "Tunde Bello", email: "tunde@example.com" },
  chidi: { id: "usr_chidi", name: "Chidi Eze", email: "chidi@example.com" },
} satisfies Record<string, MockUser>;

const summary = (user: MockUser): UserSummary => ({ id: user.id, name: user.name });

const BIZ_GLOW = "biz_glow";
const BIZ_KOLA = "biz_kola";

interface MessageSpec {
  from: "customer" | "ai" | "human";
  body: string;
  minutesAgo: number;
  by?: MockUser;
  failed?: string;
}

interface LeadSpec {
  key: string;
  businessId: string;
  name: string | null;
  waIdentifier: string;
  status: LeadStatus;
  assigned?: MockUser;
  followUpInMinutes?: number;
  notes?: string;
  source?: string;
  statusChangedBy?: MockUser;
  createdMinutesAgo: number;
  pause?: { by: MockUser | null; reason: HandoffReason; minutesAgo: number };
  resumed?: { by: MockUser; minutesAgo: number };
  messages: MessageSpec[];
}

const LEADS: LeadSpec[] = [
  {
    key: "ifeoma",
    businessId: BIZ_GLOW,
    name: "Ifeoma Nwosu",
    waIdentifier: "2348030000101",
    status: "ENGAGED",
    createdMinutesAgo: 95,
    source: "Instagram bio link",
    pause: { by: null, reason: "PAYMENT", minutesAgo: 6 },
    messages: [
      { from: "customer", body: "Hello! Is the vitamin C serum still available?", minutesAgo: 14 },
      {
        from: "ai",
        body: "Hi Ifeoma! Yes, the Vitamin C Glow Serum (30ml) is in stock at ₦18,500. Would you like to place an order?",
        minutesAgo: 13,
      },
      {
        from: "customer",
        body: "Yes please. Can I pay half now and the rest on delivery?",
        minutesAgo: 7,
      },
      {
        from: "ai",
        body: "Thanks for asking! A member of our team will confirm payment options for you shortly.",
        minutesAgo: 6,
      },
    ],
  },
  {
    key: "kemi",
    businessId: BIZ_GLOW,
    name: "Kemi Lawal",
    waIdentifier: "2348030000102",
    status: "CONVERTED",
    statusChangedBy: USERS.tunde,
    assigned: USERS.tunde,
    createdMinutesAgo: 60 * 24 * 6,
    source: "WhatsApp link",
    pause: { by: null, reason: "SENSITIVE_TOPIC", minutesAgo: 22 },
    messages: [
      { from: "customer", body: "I bought the night cream last week.", minutesAgo: 25 },
      {
        from: "customer",
        body: "My skin got a bit red and itchy after using it. Is that normal?",
        minutesAgo: 24,
      },
      {
        from: "ai",
        body: "I'm sorry to hear that. A member of our team will get back to you shortly to help.",
        minutesAgo: 22,
      },
    ],
  },
  {
    key: "yusuf",
    businessId: BIZ_GLOW,
    name: "Yusuf Danladi",
    waIdentifier: "2348030000103",
    status: "ENGAGED",
    assigned: USERS.tunde,
    followUpInMinutes: 60 * 3,
    notes: "Quote 20 Clear Skin Bundles for wedding guests (wedding on 14 Dec).",
    createdMinutesAgo: 300,
    source: "Facebook ad",
    pause: { by: USERS.tunde, reason: "MANUAL", minutesAgo: 40 },
    messages: [
      { from: "customer", body: "Do you have a bundle for oily skin?", minutesAgo: 70 },
      {
        from: "ai",
        body: "We do! The Clear Skin Bundle includes a gel cleanser, toner and oil-free moisturiser for ₦32,000.",
        minutesAgo: 69,
      },
      { from: "customer", body: "Can I get it for my wedding guests? About 20 sets.", minutesAgo: 45 },
      {
        from: "human",
        by: USERS.tunde,
        body: "Hi Yusuf, Tunde here. Congratulations! For 20 sets we can do a special price. When is the wedding?",
        minutesAgo: 38,
      },
      { from: "customer", body: "December 14th", minutesAgo: 35 },
    ],
  },
  {
    key: "ngozi",
    businessId: BIZ_GLOW,
    name: "Ngozi Adeyemi",
    waIdentifier: "2348030000104",
    status: "ENGAGED",
    createdMinutesAgo: 50,
    source: "Instagram bio link",
    messages: [
      { from: "customer", body: "What time do you close today?", minutesAgo: 12 },
      {
        from: "ai",
        body: "We're open until 7pm today (Monday to Saturday, 9am–7pm). Is there anything I can help you with?",
        minutesAgo: 12,
      },
      { from: "customer", body: "Which sunscreen is best for dark skin?", minutesAgo: 3 },
      {
        from: "ai",
        body: "Our Invisible Shield SPF 50 is made for melanin-rich skin and leaves no white cast. It's ₦12,000.",
        minutesAgo: 2,
      },
    ],
  },
  {
    key: "anon",
    businessId: BIZ_GLOW,
    name: null,
    waIdentifier: "2348030000105",
    status: "NEW",
    createdMinutesAgo: 30,
    source: "WhatsApp link",
    messages: [
      { from: "customer", body: "Hi, do you deliver to Abuja?", minutesAgo: 30 },
      {
        from: "ai",
        body: "Hi! Yes, we deliver to Abuja in 2–4 working days. Delivery is ₦3,500.",
        minutesAgo: 29,
      },
    ],
  },
  {
    key: "emeka",
    businessId: BIZ_GLOW,
    name: "Emeka Obi",
    waIdentifier: "2348030000106",
    status: "FOLLOW_UP",
    assigned: USERS.amara,
    followUpInMinutes: 60 * 26,
    notes: "Wants a gift set for his mum's birthday. Send options once new stock arrives.",
    createdMinutesAgo: 60 * 30,
    source: "Referral",
    messages: [
      { from: "customer", body: "Do you have gift sets?", minutesAgo: 60 * 29 },
      {
        from: "ai",
        body: "Our gift sets are restocking this week. Can we message you when they're back?",
        minutesAgo: 60 * 29,
      },
      { from: "customer", body: "Yes please", minutesAgo: 60 * 28 },
    ],
  },
  {
    key: "funke",
    businessId: BIZ_GLOW,
    name: "Funke Adebayo",
    waIdentifier: "2348030000107",
    status: "FOLLOW_UP",
    assigned: USERS.tunde,
    followUpInMinutes: -60 * 20,
    notes: "Asked to be reminded on payday.",
    createdMinutesAgo: 60 * 24 * 3,
    source: "Instagram bio link",
    messages: [
      { from: "customer", body: "I'll order the full routine at month end", minutesAgo: 60 * 24 * 3 },
      {
        from: "ai",
        body: "Sounds great, Funke! We'll be here when you're ready.",
        minutesAgo: 60 * 24 * 3,
      },
    ],
  },
  {
    key: "seyi",
    businessId: BIZ_GLOW,
    name: "Seyi Ogunleye",
    waIdentifier: "2348030000108",
    status: "NEW",
    followUpInMinutes: 60 * 24 * 4,
    notes: "Resend the toner price once WhatsApp reconnects.",
    createdMinutesAgo: 18,
    source: "WhatsApp link",
    messages: [
      { from: "customer", body: "How much is the toner?", minutesAgo: 18 },
      {
        from: "ai",
        body: "Our Balancing Rose Toner is ₦9,500 for 200ml.",
        minutesAgo: 17,
        failed: "WhatsApp connection dropped before the message was sent.",
      },
    ],
  },
  {
    key: "bola",
    businessId: BIZ_GLOW,
    name: "Bola Ahmed",
    waIdentifier: "2348030000109",
    status: "CONVERTED",
    statusChangedBy: USERS.amara,
    assigned: USERS.amara,
    createdMinutesAgo: 60 * 24 * 2,
    source: "Facebook ad",
    resumed: { by: USERS.amara, minutesAgo: 60 * 20 },
    messages: [
      { from: "customer", body: "I've sent the transfer for the bundle", minutesAgo: 60 * 22 },
      {
        from: "human",
        by: USERS.amara,
        body: "Received, thank you Bola! Your order ships tomorrow morning.",
        minutesAgo: 60 * 21,
      },
      { from: "customer", body: "Thank you!", minutesAgo: 60 * 21 },
    ],
  },
  {
    key: "halima",
    businessId: BIZ_GLOW,
    name: "Halima Musa",
    waIdentifier: "2348030000110",
    status: "LOST",
    statusChangedBy: USERS.tunde,
    createdMinutesAgo: 60 * 24 * 9,
    source: "Instagram bio link",
    messages: [
      { from: "customer", body: "Too expensive for me, maybe later", minutesAgo: 60 * 24 * 8 },
      {
        from: "ai",
        body: "No problem at all, Halima. We're here whenever you're ready.",
        minutesAgo: 60 * 24 * 8,
      },
    ],
  },
  {
    key: "grace",
    businessId: BIZ_GLOW,
    name: "Grace Etim",
    waIdentifier: "2348030000111",
    status: "OPTED_OUT",
    statusChangedBy: USERS.amara,
    createdMinutesAgo: 60 * 24 * 12,
    source: "WhatsApp link",
    messages: [
      { from: "customer", body: "Please stop messaging me", minutesAgo: 60 * 24 * 11 },
      {
        from: "human",
        by: USERS.amara,
        body: "Understood, Grace. We won't contact you again. Sorry for the trouble.",
        minutesAgo: 60 * 24 * 11,
      },
    ],
  },
  // --- Second tenant: used to prove the dashboard never mixes businesses ---
  {
    key: "kola_dayo",
    businessId: BIZ_KOLA,
    name: "Dayo Martins",
    waIdentifier: "2348030000201",
    status: "ENGAGED",
    createdMinutesAgo: 40,
    source: "Google Maps",
    pause: { by: null, reason: "AI_UNCERTAIN", minutesAgo: 9 },
    messages: [
      { from: "customer", body: "Can you fix water damage on a Pixel 7?", minutesAgo: 11 },
      {
        from: "ai",
        body: "Thanks for asking. A technician will confirm whether we can repair that model shortly.",
        minutesAgo: 9,
      },
    ],
  },
  {
    key: "kola_zainab",
    businessId: BIZ_KOLA,
    name: "Zainab Bello",
    waIdentifier: "2348030000202",
    status: "FOLLOW_UP",
    assigned: USERS.chidi,
    followUpInMinutes: 60 * 4,
    createdMinutesAgo: 60 * 5,
    source: "Walk-in",
    messages: [
      { from: "customer", body: "Is my screen replacement ready?", minutesAgo: 60 * 5 },
      {
        from: "ai",
        body: "Your repair is in progress. We'll message you as soon as it's ready for pickup.",
        minutesAgo: 60 * 5,
      },
    ],
  },
  {
    key: "kola_tobi",
    businessId: BIZ_KOLA,
    name: "Tobi Akin",
    waIdentifier: "2348030000203",
    status: "CONVERTED",
    statusChangedBy: USERS.chidi,
    createdMinutesAgo: 60 * 24,
    source: "Google Maps",
    messages: [
      { from: "customer", body: "Picked it up, works perfectly. Thanks!", minutesAgo: 60 * 20 },
      {
        from: "ai",
        body: "Glad to hear it, Tobi! Thanks for choosing Kola Phone Repairs.",
        minutesAgo: 60 * 20,
      },
    ],
  },
];

export function buildSeed(now: number = Date.now()): MockDb {
  const at = (minutesAgo: number) => new Date(now - minutesAgo * 60_000).toISOString();

  const leads: Lead[] = [];
  const conversations: Conversation[] = [];
  const messages: Message[] = [];
  const handoffEvents: HandoffEvent[] = [];

  for (const spec of LEADS) {
    const leadId = `lead_${spec.key}`;
    const conversationId = `conv_${spec.key}`;
    const lastMinutesAgo = Math.min(...spec.messages.map((m) => m.minutesAgo));

    leads.push({
      id: leadId,
      businessId: spec.businessId,
      waIdentifier: spec.waIdentifier,
      name: spec.name,
      // Demo photos in public/avatars/ (see CREDITS.md); unnamed leads keep initials.
      avatarUrl: spec.name ? `/avatars/${spec.key}.webp` : null,
      status: spec.status,
      assignedUser: spec.assigned ? summary(spec.assigned) : null,
      followUpDueAt:
        spec.followUpInMinutes !== undefined ? at(-spec.followUpInMinutes) : null,
      source: spec.source ?? null,
      notes: spec.notes ?? null,
      statusChangedBy: spec.statusChangedBy ? summary(spec.statusChangedBy) : null,
      statusChangedAt: spec.statusChangedBy ? at(lastMinutesAgo) : null,
      createdAt: at(spec.createdMinutesAgo),
      updatedAt: at(lastMinutesAgo),
    });

    conversations.push({
      id: conversationId,
      businessId: spec.businessId,
      leadId,
      isAutomationPaused: Boolean(spec.pause),
      pausedBy: spec.pause?.by ? summary(spec.pause.by) : null,
      pausedAt: spec.pause ? at(spec.pause.minutesAgo) : null,
      handoffReason: spec.pause?.reason ?? null,
      lastResumedBy: spec.resumed ? summary(spec.resumed.by) : null,
      lastResumedAt: spec.resumed ? at(spec.resumed.minutesAgo) : null,
    });

    spec.messages.forEach((m, index) => {
      messages.push({
        id: `msg_${spec.key}_${index}`,
        businessId: spec.businessId,
        conversationId,
        direction: m.from === "customer" ? "INBOUND" : "OUTBOUND",
        author: m.from === "customer" ? "CUSTOMER" : m.from === "ai" ? "AI" : "HUMAN",
        sentBy: m.from === "human" && m.by ? summary(m.by) : null,
        body: m.body,
        deliveryState: m.from === "customer" ? "RECEIVED" : m.failed ? "FAILED" : "SENT",
        failureReason: m.failed ?? null,
        createdAt: at(m.minutesAgo),
      });
    });

    if (spec.pause) {
      if (spec.pause.reason !== "MANUAL") {
        handoffEvents.push({
          id: `hof_${spec.key}_ai`,
          businessId: spec.businessId,
          conversationId,
          action: "AI_HANDOFF",
          actor: null,
          reason: spec.pause.reason,
          createdAt: at(spec.pause.minutesAgo),
        });
      }
      if (spec.pause.by) {
        handoffEvents.push({
          id: `hof_${spec.key}_take`,
          businessId: spec.businessId,
          conversationId,
          action: "TAKEOVER",
          actor: summary(spec.pause.by),
          reason: spec.pause.reason,
          createdAt: at(spec.pause.minutesAgo),
        });
      }
    }
    if (spec.resumed) {
      handoffEvents.push(
        {
          id: `hof_${spec.key}_take`,
          businessId: spec.businessId,
          conversationId,
          action: "TAKEOVER",
          actor: summary(spec.resumed.by),
          reason: "MANUAL",
          createdAt: at(spec.resumed.minutesAgo + 90),
        },
        {
          id: `hof_${spec.key}_resume`,
          businessId: spec.businessId,
          conversationId,
          action: "RESUME",
          actor: summary(spec.resumed.by),
          reason: null,
          createdAt: at(spec.resumed.minutesAgo),
        },
      );
    }
  }

  return {
    users: Object.values(USERS),
    businesses: [
      { id: BIZ_GLOW, name: "Glow Skincare Lagos" },
      { id: BIZ_KOLA, name: "Kola Phone Repairs" },
    ],
    memberships: [
      { userId: USERS.amara.id, businessId: BIZ_GLOW, role: "OWNER" },
      { userId: USERS.tunde.id, businessId: BIZ_GLOW, role: "STAFF" },
      { userId: USERS.chidi.id, businessId: BIZ_KOLA, role: "OWNER" },
      { userId: USERS.amara.id, businessId: BIZ_KOLA, role: "STAFF" },
    ],
    leads,
    conversations,
    messages,
    handoffEvents,
    businessContexts: [
      {
        businessId: BIZ_GLOW,
        about:
          "Glow Skincare Lagos makes skincare for melanin-rich skin: serums, sunscreen, toners and bundles. Everything is cruelty-free and made in Nigeria.",
        catalog: [
          { id: "cat_serum", name: "Vitamin C Glow Serum (30ml)", price: "₦18,500", details: "Brightens dark spots. Use in the morning, before sunscreen." },
          { id: "cat_spf", name: "Invisible Shield SPF 50", price: "₦12,000", details: "No white cast. Reapply every 2 hours outdoors." },
          { id: "cat_toner", name: "Balancing Rose Toner (200ml)", price: "₦9,500", details: "Alcohol-free. Suits oily and combination skin." },
          { id: "cat_bundle", name: "Clear Skin Bundle", price: "₦32,000", details: "Gel cleanser, toner and oil-free moisturiser." },
        ],
        faqs: [
          { id: "faq_abuja", question: "Do you deliver to Abuja?", answer: "Yes. Delivery to Abuja takes 2 to 4 working days and costs ₦3,500." },
          { id: "faq_pregnant", question: "Can I use the serum while pregnant?", answer: "Please check with your doctor first. A member of our team can share the full ingredient list." },
        ],
        hours: "Monday to Saturday, 9am to 6pm. Closed on Sundays and public holidays.",
        deliveryAndPayment:
          "Lagos: same or next day, ₦2,000. Other states: 2 to 4 working days, ₦3,500. Payment by bank transfer before dispatch; a team member confirms every transfer.",
        tone: "FRIENDLY",
        greeting: "Hi! Welcome to Glow Skincare Lagos. What can I help you with today?",
        handoffTopics: ["refund", "bulk order", "wholesale", "pregnant"],
        updatedAt: at(60 * 26),
        updatedBy: summary(USERS.amara),
      },
      {
        businessId: BIZ_KOLA,
        about: "Kola Phone Repairs fixes phones and tablets in Yaba, Lagos: screens, batteries, charging ports and water damage.",
        catalog: [
          { id: "cat_screen", name: "Screen replacement", price: "from ₦25,000", details: "Price depends on the model. Most repairs are ready the same day." },
          { id: "cat_battery", name: "Battery replacement", price: "from ₦15,000", details: "90-day warranty." },
        ],
        faqs: [],
        hours: "Monday to Saturday, 8am to 7pm.",
        deliveryAndPayment: "Walk-in at our Yaba shop. Pay by transfer or cash on pickup.",
        tone: "PROFESSIONAL",
        greeting: "Hello, this is Kola Phone Repairs. Which device needs fixing?",
        handoffTopics: ["warranty claim"],
        updatedAt: at(60 * 24 * 5),
        updatedBy: summary(USERS.chidi),
      },
    ],
  };
}
