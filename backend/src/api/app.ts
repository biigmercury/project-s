import cookieParser from "cookie-parser";
import cors from "cors";
import express from "express";
import { env } from "../config/env.js";
import { logger } from "../lib/logger.js";
import { authRouter, requireAuth, requireMember } from "./auth.js";
import { errorHandler, HttpError } from "./http.js";
import { conversationsRouter } from "./routes/conversations.js";
import { leadsRouter } from "./routes/leads.js";
import { repliesRouter, settingsRouter } from "./routes/replies.js";
import { businessesRouter } from "./routes/businesses.js";
import { accountsRouter, invitesRouter } from "./routes/accounts.js";
import { membersRouter, rolesRouter } from "./routes/team.js";
import { whatsappRouter } from "./routes/workspace.js";
import { statsRouter } from "./routes/stats.js";
import { contactsRouter, listsRouter } from "./routes/contacts.js";
import { syncRouter } from "./routes/sync.js";
import { broadcastsRouter } from "./routes/broadcasts.js";
import { billingRouter } from "./routes/billing.js";
import { scheduledRouter } from "./routes/scheduled.js";
import { notificationsRouter, pushRouter } from "./routes/notifications.js";
import { eventsHandler } from "./sse.js";

export function createApp() {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", env().TRUST_PROXY_HOPS);
  app.use((req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "no-referrer");
    const start = Date.now();
    // Method, route and status only: no bodies, no query strings.
    res.on("finish", () =>
      logger.info({ method: req.method, path: req.path, status: res.statusCode, ms: Date.now() - start }, "request"),
    );
    next();
  });
  app.use(cors({ origin: env().CORS_ORIGIN.split(","), credentials: true }));
  app.use(express.json({ limit: "200kb" }));
  app.use(cookieParser());

  app.get("/health", (_req, res) => void res.json({ ok: true }));
  app.use("/auth", authRouter);
  app.use("/auth", accountsRouter);
  app.use("/invites", invitesRouter);

  app.use("/businesses", businessesRouter);
  app.use("/push", requireAuth, pushRouter);

  const business = express.Router({ mergeParams: true });
  business.use(requireAuth, requireMember());
  business.use("/conversations", conversationsRouter);
  business.use("/leads", leadsRouter);
  business.use("/replies", repliesRouter);
  business.use("/settings", settingsRouter);
  business.use("/whatsapp", whatsappRouter);
  business.use("/members", membersRouter);
  business.use("/roles", rolesRouter);
  business.use("/stats", statsRouter);
  business.use("/notifications", notificationsRouter);
  business.use("/scheduled", scheduledRouter);
  business.use("/sync", syncRouter);
  business.use("/broadcasts", broadcastsRouter);
  business.use("/billing", billingRouter);
  business.use("/contacts", contactsRouter);
  business.use("/lists", listsRouter);
  business.get("/events", eventsHandler);
  app.use("/businesses/:businessId", business);

  app.use((_req, _res, next) => next(new HttpError(404, "Route not found", "not_found")));
  app.use(errorHandler);
  return app;
}
