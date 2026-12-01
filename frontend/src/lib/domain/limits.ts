/** WhatsApp's text message limit. */
export const MAX_MESSAGE_LENGTH = 4096;
/** ASSUMPTION: lead notes limit, to be confirmed against the Prisma column. */
export const MAX_NOTES_LENGTH = 2000;
/** ASSUMPTION: lead display-name limit. */
export const MAX_LEAD_NAME_LENGTH = 80;

/** ASSUMPTION: AI settings limits (keeps the AI prompt a sensible size). */
export const AI_CONTEXT_LIMITS = {
  about: 1000,
  catalogItems: 50,
  itemName: 80,
  itemPrice: 30,
  itemDetails: 300,
  faqs: 30,
  question: 200,
  answer: 1000,
  hours: 300,
  deliveryAndPayment: 1000,
  greeting: 300,
  handoffTopics: 20,
  handoffTopic: 40,
} as const;
