// Transactional email through Resend's HTTP API. Without RESEND_API_KEY nothing is sent;
// outside production the message is written to the log so sign-up can be tried locally.
import { env } from "../config/env.js";
import { logger } from "./logger.js";

export interface Mail {
  to: string;
  subject: string;
  text: string;
}

export async function sendMail(mail: Mail): Promise<void> {
  const { RESEND_API_KEY, EMAIL_FROM, NODE_ENV } = env();
  if (!RESEND_API_KEY) {
    if (NODE_ENV === "production") throw new Error("Email is not set up (RESEND_API_KEY is missing)");
    logger.info({ to: mail.to, subject: mail.subject, text: mail.text }, "email (not sent: no RESEND_API_KEY)");
    return;
  }
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: EMAIL_FROM, to: [mail.to], subject: mail.subject, text: mail.text }),
  });
  if (!res.ok) throw new Error(`Email provider answered ${res.status}`);
}
