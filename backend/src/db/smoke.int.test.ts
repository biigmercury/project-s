import { beforeEach, expect, it } from "vitest";
import { prisma } from "./prisma.js";
import { createBusiness, resetDb } from "../../test/db.js";

beforeEach(resetDb);

it("talks to the test database", async () => {
  const b = await createBusiness();
  const replies = await prisma.reply.findMany({ where: { businessId: b.id }, include: { keywords: true } });
  expect(replies).toHaveLength(5);
  const settings = await prisma.businessSettings.findUniqueOrThrow({ where: { businessId: b.id } });
  expect(settings.handoffKeywords).toContain("payment");
  expect((settings.businessHours as Record<string, unknown>).sat).toBeNull();
});
