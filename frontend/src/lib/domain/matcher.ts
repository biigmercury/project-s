// Copied from backend/src/matching/matcher.ts (project-s) so the mock and the
// reply tester decide exactly like the worker. Keep in sync with the backend.
// Rule-based reply selection. Pure functions only: no database, no I/O.
// Given a customer's message, the business's reply library and a little
// conversation state, decide what (if anything) to send.

export interface LibraryReply {
  id: string;
  title: string;
  menuLabel: string;
  menuOrder: number;
  priority: number;
  keywords: string[];
}

export interface MatchSettings {
  handoffKeywords: string[];
  optOutKeywords: string[];
  greetingKeywords: string[];
  maxRepliesPerMessage: number;
}

export interface MatchState {
  /** The welcome menu was sent to this customer within the cooldown window. */
  menuSentRecently: boolean;
  /** Reply ids already sent to this customer within the cooldown window. */
  recentlySentReplyIds: ReadonlySet<string>;
}

export type Decision =
  | { type: "opt_out"; keyword: string }
  | { type: "handoff"; reason: string; keyword?: string }
  | { type: "replies"; matches: { replyId: string; keyword: string }[]; suppressed: string[] }
  | { type: "menu"; greeting: boolean }
  | { type: "none"; reason: "cooldown" | "greeting_after_menu" | "empty"; suppressed: string[] };

/** Lowercase, strip accents and punctuation, collapse whitespace. */
export function normalize(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/['’]/g, "") // "I've" -> "ive", "what's" -> "whats"
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Whole-word / whole-phrase containment on normalized strings. */
export function containsPhrase(normalizedText: string, phrase: string): boolean {
  const p = normalize(phrase);
  if (!p) return false;
  return ` ${normalizedText} `.includes(` ${p} `);
}

function firstMatch(normalizedText: string, phrases: string[]): string | undefined {
  // Longest phrase first so "speak to someone" wins over "someone".
  return [...phrases]
    .sort((a, b) => normalize(b).length - normalize(a).length)
    .find((p) => containsPhrase(normalizedText, p));
}

/** Active replies in the order they appear in the welcome menu. */
export function menuOrder(replies: LibraryReply[]): LibraryReply[] {
  return [...replies].sort((a, b) => a.menuOrder - b.menuOrder || a.title.localeCompare(b.title));
}

export function buildMenuText(intro: string, replies: LibraryReply[]): string {
  const lines = menuOrder(replies).map((r, i) => `${i + 1}. ${r.menuLabel}`);
  return [intro.trim(), "", ...lines].join("\n");
}

export function decide(
  text: string,
  replies: LibraryReply[],
  settings: MatchSettings,
  state: MatchState,
): Decision {
  const msg = normalize(text);
  if (!msg) return { type: "none", reason: "empty", suppressed: [] };

  // 1. Opt-out: only when the whole message is the opt-out word ("stop"),
  //    so "which bus stop is closest" does not opt someone out.
  const optOut = settings.optOutKeywords.find((k) => normalize(k) === msg);
  if (optOut) return { type: "opt_out", keyword: optOut };

  // 2. Explicit request for a person, payment questions, etc.
  const handoff = firstMatch(msg, settings.handoffKeywords);
  if (handoff) return { type: "handoff", reason: `Asked about "${handoff}"`, keyword: handoff };

  // 3. Answer to the menu: the whole message is a menu number.
  if (/^\d{1,2}$/.test(msg)) {
    const picked = menuOrder(replies)[Number(msg) - 1];
    if (picked) return withCooldown([{ replyId: picked.id, keyword: msg }], state);
  }

  // 4. Keyword matches across the library.
  const matched: { reply: LibraryReply; keyword: string }[] = [];
  for (const reply of replies) {
    const kw = firstMatch(msg, reply.keywords);
    if (kw) matched.push({ reply, keyword: kw });
  }
  if (matched.length > 0) {
    matched.sort(
      (a, b) =>
        b.reply.priority - a.reply.priority ||
        normalize(b.keyword).length - normalize(a.keyword).length ||
        a.reply.menuOrder - b.reply.menuOrder,
    );
    const top = matched
      .slice(0, Math.max(1, settings.maxRepliesPerMessage))
      .map((m) => ({ replyId: m.reply.id, keyword: m.keyword }));
    return withCooldown(top, state);
  }

  // 5. Nothing matched.
  const isGreeting = settings.greetingKeywords.some((g) => normalize(g) === msg);
  if (!state.menuSentRecently) return { type: "menu", greeting: isGreeting };
  if (isGreeting) return { type: "none", reason: "greeting_after_menu", suppressed: [] };
  return { type: "handoff", reason: "Message not understood after the menu was sent" };
}

function withCooldown(
  matches: { replyId: string; keyword: string }[],
  state: MatchState,
): Decision {
  const fresh = matches.filter((m) => !state.recentlySentReplyIds.has(m.replyId));
  const suppressed = matches.filter((m) => state.recentlySentReplyIds.has(m.replyId)).map((m) => m.replyId);
  if (fresh.length === 0) return { type: "none", reason: "cooldown", suppressed };
  return { type: "replies", matches: fresh, suppressed };
}
