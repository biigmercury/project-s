// Seeds the Skillboost pilot workspace and a second test business used to check data isolation.
// Owner login comes from SEED_OWNER_EMAIL / SEED_OWNER_PASSWORD; nothing is hard-coded.
import bcrypt from "bcryptjs";
import { prisma } from "../src/db/prisma.js";
import { normalize } from "../src/matching/matcher.js";
import { skillboostReplies, type SeedReply } from "./seed-data/skillboost.js";

async function seedBusiness(name: string, slug: string, replies: SeedReply[]) {
  const business = await prisma.business.upsert({
    where: { slug },
    create: { name, slug, settings: { create: {} }, connection: { create: {} } },
    update: { name },
  });

  for (const r of replies) {
    const existing = await prisma.reply.findFirst({ where: { businessId: business.id, title: r.title } });
    const data = { title: r.title, body: r.body, menuLabel: r.menuLabel, menuOrder: r.menuOrder };
    const reply = existing
      ? await prisma.reply.update({ where: { id: existing.id }, data })
      : await prisma.reply.create({ data: { ...data, businessId: business.id } });

    await prisma.keyword.deleteMany({ where: { replyId: reply.id } });
    await prisma.keyword.createMany({
      data: [...new Set(r.keywords.map(normalize))].map((phrase) => ({ businessId: business.id, replyId: reply.id, phrase })),
      skipDuplicates: true,
    });
  }
  return business;
}

async function main() {
  const skillboost = await seedBusiness("Skillboost", "skillboost", skillboostReplies);
  await seedBusiness("Isolation Test Business", "isolation-test", [
    {
      key: "hours",
      title: "Opening Hours",
      menuLabel: "Opening hours",
      menuOrder: 1,
      keywords: ["opening hours", "open"],
      body: "We are open Monday to Friday, 9am to 5pm.",
    },
  ]);

  const email = process.env.SEED_OWNER_EMAIL;
  const password = process.env.SEED_OWNER_PASSWORD;
  if (email && password) {
    const user = await prisma.user.upsert({
      where: { email },
      create: { email, name: process.env.SEED_OWNER_NAME ?? "Skillboost Owner", passwordHash: await bcrypt.hash(password, 12) },
      update: {},
    });
    await prisma.membership.upsert({
      where: { businessId_userId: { businessId: skillboost.id, userId: user.id } },
      create: { businessId: skillboost.id, userId: user.id, role: "OWNER" },
      update: { role: "OWNER" },
    });
    console.log(`Owner ${email} linked to Skillboost.`);
  } else {
    console.log("SEED_OWNER_EMAIL / SEED_OWNER_PASSWORD not set: skipped creating an owner login.");
  }
  console.log("Seed complete.");
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
