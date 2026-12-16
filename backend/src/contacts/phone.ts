// Phone numbers are stored as E.164 (+2348030000101). People type them many ways.

/** Normalise a typed phone number to E.164, or null when it can't be a real number. */
export function normalizePhone(raw: string | number | null | undefined): string | null {
  if (raw === null || raw === undefined) return null;
  let s = String(raw).trim();
  if (!s) return null;
  // A spreadsheet may hand over 2.3480300001e12 for a long number.
  if (/^\d(\.\d+)?e\+?\d+$/i.test(s)) s = BigInt(Math.round(Number(s))).toString();
  const hasPlus = s.startsWith("+");
  let d = s.replace(/\D/g, "");
  if (!d) return null;
  if (hasPlus) return validE164(d);
  if (d.startsWith("00")) return validE164(d.slice(2));
  // Nigerian local format: 080… (11 digits) or 80… (10 digits, leading zero lost by a spreadsheet).
  if (d.startsWith("0") && d.length === 11) return validE164(`234${d.slice(1)}`);
  if (/^[789]\d{9}$/.test(d)) return validE164(`234${d}`);
  if (d.startsWith("234") && d.length === 13) return validE164(d);
  d = d.replace(/^0+/, "");
  return validE164(d);
}

function validE164(digits: string): string | null {
  // E.164: 8 to 15 digits, no leading zero. Nigerian numbers must be exactly 13 digits.
  if (!/^[1-9]\d{7,14}$/.test(digits)) return null;
  if (digits.startsWith("234") && digits.length !== 13) return null;
  return `+${digits}`;
}

/** WhatsApp chat id for a phone number. */
export const jidFor = (e164: string) => `${e164.slice(1)}@s.whatsapp.net`;
