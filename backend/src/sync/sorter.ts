// Chat sorter: reads the last few messages of a chat and guesses the lead's status.
//
// A small naive Bayes text classifier that runs inside the server (no external AI service, no
// cost, no customer text leaving the machine). Features are the words and word pairs of each
// message tagged with who said it, plus a few shape features (who spoke last, whether the
// business ever answered). Trained at start-up on synthetic conversations (training.ts).
import { generateTrainingSet, LABELS, type SortLabel } from "./training.js";

export interface SortMessage {
  fromMe: boolean;
  text: string;
}
export interface SortResult {
  status: SortLabel;
  confidence: number;
}

/** Below this confidence a person confirms the suggestion instead of it being applied. */
export const CONFIDENCE_THRESHOLD = 0.7;
const LAST_MESSAGES = 10;

/** Words that mean "stop messaging me" on their own. A rule, not a guess: this must never be missed. */
const STOP_RULE = /^(stop|unsubscribe|opt ?out|stop (it|please|messaging me|sending me messages)|please stop)$|\b(do ?n[o']?t|never|no more|stop)\b.{0,20}\b(message|text|contact|send|call|whatsapp)\b|\bremove (me|my number)\b|\bunsubscribe\b/i;

const tokenize = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9'\s]/g, " ")
    .split(/\s+/)
    .filter((t) => t.length > 0 && t.length < 25);

export function featuresOf(messages: SortMessage[]): string[] {
  const recent = messages.filter((m) => m.text.trim()).slice(-LAST_MESSAGES);
  const f: string[] = [];
  recent.forEach((m, i) => {
    const who = m.fromMe ? "b" : "c";
    const isLast = i === recent.length - 1;
    const words = tokenize(m.text);
    for (let k = 0; k < words.length; k++) {
      f.push(`${who}:${words[k]}`);
      if (k + 1 < words.length) f.push(`${who}:${words[k]}_${words[k + 1]}`);
      if (isLast) f.push(`last${who}:${words[k]}`, `last${who}:${words[k]}`); // the final message weighs double
    }
  });
  const last = recent[recent.length - 1];
  f.push(`@last_${last ? (last.fromMe ? "business" : "customer") : "none"}`);
  f.push(`@business_replied_${recent.some((m) => m.fromMe)}`);
  f.push(`@customer_msgs_${Math.min(recent.filter((m) => !m.fromMe).length, 4)}`);
  f.push(`@total_${Math.min(recent.length, 6)}`);
  return f;
}

interface Model {
  logPrior: Record<SortLabel, number>;
  logLik: Record<SortLabel, Map<string, number>>;
  unseen: Record<SortLabel, number>;
  vocab: Set<string>;
}

function train(): Model {
  const examples = generateTrainingSet();
  const counts = Object.fromEntries(LABELS.map((l) => [l, new Map<string, number>()])) as Record<SortLabel, Map<string, number>>;
  const totals = Object.fromEntries(LABELS.map((l) => [l, 0])) as Record<SortLabel, number>;
  const docs = Object.fromEntries(LABELS.map((l) => [l, 0])) as Record<SortLabel, number>;
  const vocab = new Set<string>();
  for (const ex of examples) {
    docs[ex.label]++;
    for (const f of featuresOf(ex.messages)) {
      counts[ex.label].set(f, (counts[ex.label].get(f) ?? 0) + 1);
      totals[ex.label]++;
      vocab.add(f);
    }
  }
  const V = vocab.size;
  const logLik = {} as Model["logLik"];
  const unseen = {} as Model["unseen"];
  const logPrior = {} as Model["logPrior"];
  for (const l of LABELS) {
    logLik[l] = new Map();
    for (const [f, n] of counts[l]) logLik[l].set(f, Math.log((n + 1) / (totals[l] + V)));
    unseen[l] = Math.log(1 / (totals[l] + V));
    logPrior[l] = Math.log(docs[l] / examples.length);
  }
  return { logPrior, logLik, unseen, vocab };
}

let model: Model | null = null;

/** Guess a status for a chat, with a confidence between 0 and 1. */
export function sortChat(messages: SortMessage[]): SortResult {
  const usable = messages.filter((m) => m.text.trim());
  if (usable.length === 0) return { status: "NEW", confidence: 0.3 };

  // An explicit opt-out from the customer is certain, whatever came before.
  const lastCustomer = [...usable].reverse().find((m) => !m.fromMe);
  if (lastCustomer && STOP_RULE.test(lastCustomer.text.trim())) return { status: "OPTED_OUT", confidence: 0.99 };

  model ??= train();
  const feats = featuresOf(usable);
  const known = feats.filter((f) => model!.vocab.has(f) && !f.startsWith("@")).length;
  const scores = LABELS.map((l) => {
    let s = model!.logPrior[l];
    for (const f of feats) s += model!.logLik[l].get(f) ?? model!.unseen[l];
    return s;
  });
  // Naive Bayes is overconfident because it treats every word as independent evidence.
  // Dividing by the amount of evidence turns the scores into a calibrated-looking softmax.
  const temperature = Math.max(1, feats.length / 6);
  const max = Math.max(...scores);
  const exps = scores.map((s) => Math.exp((s - max) / temperature));
  const sum = exps.reduce((a, b) => a + b, 0);
  let best = 0;
  exps.forEach((e, i) => e > exps[best] && (best = i));
  let confidence = exps[best] / sum;
  // Hardly any recognised words: don't claim certainty about something we haven't seen.
  if (known < 2) confidence = Math.min(confidence, 0.4);
  return { status: LABELS[best], confidence: Math.round(confidence * 1000) / 1000 };
}

/** For tests: forget the trained model. */
export const _reset = () => (model = null);
