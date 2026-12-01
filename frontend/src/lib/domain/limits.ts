/** Backend limits (backend/src/api routes, zod schemas). */

/** POST /conversations/:id/messages: text 1–4000 characters. */
export const MAX_MESSAGE_LENGTH = 4000;
/** PATCH /leads/:id */
export const MAX_NOTES_LENGTH = 5000;
export const MAX_LEAD_NAME_LENGTH = 120;
export const MAX_LEAD_SOURCE_LENGTH = 120;

/** Reply library (POST/PATCH /replies). */
export const REPLY_LIMITS = {
  title: 120,
  body: 4000,
  menuLabel: 60,
  keyword: 60,
  keywords: 50,
} as const;

/** Settings messages (welcome menu intro, hand-off, after-hours). */
export const MAX_SETTINGS_MESSAGE_LENGTH = 1000;
