// Daily data retention (PRD privacy): delete message content older than each
// business's retention period (default 90 days). Lead records and audit entries stay.
import { prisma } from "../db/prisma.js";
import { logger } from "../lib/logger.js";

export async function runRetention(now = new Date()): Promise<{ businessId: string; deleted: number }[]> {
  const all = await prisma.businessSettings.findMany({ select: { businessId: true, messageRetentionDays: true } });
  const results = [];
  for (const { businessId, messageRetentionDays } of all) {
    const cutoff = new Date(now.getTime() - messageRetentionDays * 86_400_000);
    const { count } = await prisma.message.deleteMany({ where: { businessId, createdAt: { lt: cutoff } } });
    if (count > 0) {
      await prisma.auditLog.create({
        data: { businessId, action: "retention.delete-messages", target: `${count} messages older than ${messageRetentionDays} days` },
      });
    }
    logger.info({ businessId, deleted: count, retentionDays: messageRetentionDays }, "retention run");
    results.push({ businessId, deleted: count });
  }
  // Short-lived records that are no use once expired.
  await prisma.importBatch.deleteMany({ where: { expiresAt: { lt: now } } });
  await prisma.pendingSignup.deleteMany({ where: { expiresAt: { lt: now } } });
  await prisma.passwordReset.deleteMany({ where: { expiresAt: { lt: now } } });
  await prisma.invite.deleteMany({ where: { expiresAt: { lt: new Date(now.getTime() - 30 * 86_400_000) } } });
  await prisma.notification.deleteMany({ where: { createdAt: { lt: new Date(now.getTime() - 60 * 86_400_000) } } });
  return results;
}
