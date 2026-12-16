import { prisma } from "../src/db/prisma.js";
import { hashPassword } from "../src/api/auth.js";
import { normalize } from "../src/matching/matcher.js";
import { skillboostReplies } from "../prisma/seed-data/skillboost.js";
import { resetFakes } from "./fakes.js";

const TABLES = [
  "BroadcastRecipient", "Broadcast", "ScheduledMessage", "ListMember", "ContactList", "ImportBatch", "ChatSync",
  "Notification", "NotificationPref", "PushSubscription", "Invite", "PendingSignup", "PasswordReset", "CustomRole",
  "AuditLog", "ReplyLog", "Keyword", "Reply", "ConversationEvent", "Message", "Conversation", "Lead",
  "WhatsAppAuthKey", "WhatsAppConnection", "Membership", "BusinessSettings", "User", "Business",
];

export async function resetDb() {
  resetFakes();
  await prisma.$executeRawUnsafe(`TRUNCATE ${TABLES.map((t) => `"${t}"`).join(", ")} CASCADE`);
}

let n = 0;
export async function createUser(name = "User", password = "password123") {
  n++;
  return prisma.user.create({ data: { email: `user${n}-${Date.now()}@test.local`, name, passwordHash: await hashPassword(password) } });
}

/** A business with the Skillboost reply library, settings and a connection row. */
export async function createBusiness(name = "Skillboost", withReplies = true) {
  n++;
  const business = await prisma.business.create({
    data: { name, slug: `${name.toLowerCase().replace(/\W+/g, "-")}-${n}`, settings: { create: { groupingDelaySeconds: 0 } }, connection: { create: {} } },
  });
  if (withReplies) {
    for (const r of skillboostReplies) {
      await prisma.reply.create({
        data: {
          businessId: business.id, title: r.title, body: r.body, menuLabel: r.menuLabel, menuOrder: r.menuOrder,
          keywords: { create: [...new Set(r.keywords.map(normalize))].map((phrase) => ({ businessId: business.id, phrase })) },
        },
      });
    }
  }
  return business;
}

export async function addMember(businessId: string, userId: string, role: "OWNER" | "MANAGER" | "STAFF" = "OWNER") {
  return prisma.membership.create({ data: { businessId, userId, role } });
}
