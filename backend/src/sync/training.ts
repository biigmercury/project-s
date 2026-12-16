// Synthetic training conversations for the chat sorter.
//
// There is no real labelled data yet, so we generate it: each class has phrase pools for what a
// customer and the business typically say, and conversations are assembled from them with a
// seeded random generator (the same data every run). When real, founder-confirmed chats exist
// (the review list produces them), they should be added here and the model retrained.
import type { SortMessage } from "./sorter.js";

export type SortLabel = "NEW" | "ENGAGED" | "FOLLOW_UP" | "CONVERTED" | "LOST" | "OPTED_OUT";
export interface Example {
  label: SortLabel;
  messages: SortMessage[];
}

/** Small seeded PRNG so training is repeatable. */
function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const greetings = ["hello", "hi", "good morning", "good afternoon", "good evening", "hello sir", "hi ma", "hey", "hello please", "good day"];
const topics = ["data analytics", "the course", "your training", "the program", "the class", "your service", "the product", "the package", "your offer", "the bootcamp"];
const askInfo = [
  "how much is {t}", "what is the price of {t}", "please send me details about {t}", "i want to know more about {t}", "when does {t} start",
  "can i get the price list", "what do you offer", "do you have {t}", "i saw your ad on instagram", "i saw your post on facebook about {t}",
  "how do i register for {t}", "is {t} still available", "what are the requirements for {t}", "how long is {t}", "do you do online classes",
];
const bizAnswers = [
  "{t} costs 50,000 naira and starts next month", "thank you for reaching out, here are the details", "we have a class starting on monday",
  "the fee is 75,000 naira, you can pay in two installments", "welcome, how can we help you today", "yes it is available, would you like to register",
  "classes hold online every saturday", "please see the brochure attached", "our next cohort starts in two weeks", "happy to help, what would you like to know",
];
const bizPush = ["are you still interested", "just checking in on your enquiry", "do you have any questions", "kindly let us know if you want to register", "we have only a few slots left"];
const custQuestions = [
  "is there a discount", "can i pay in installments", "where is the location", "what time does it hold", "do i get a certificate",
  "what will i learn", "who are the instructors", "can i attend on weekends", "how many weeks is it", "is it beginner friendly",
  "what laptop do i need", "do you have a payment plan", "can i see the curriculum", "is there a refund policy", "how many students per class",
];
const thinking = [
  "let me think about it", "i will get back to you", "i'll let you know", "let me discuss with my husband", "let me check my account and revert",
  "i will call you later", "please call me tomorrow", "send me the account number later", "not now, maybe next month", "i will confirm by the weekend",
  "can you remind me next week", "i need some time", "let me see if i can raise the money", "i'll make payment soon", "give me till friday",
];
const paid = [
  "i have paid", "payment done", "i just made the transfer", "see the receipt", "i sent the money", "transfer completed, please confirm", "i have made the payment of 50,000",
  "here is my proof of payment", "paid, kindly confirm", "i made the deposit just now", "payment sent", "i have registered and paid",
];
const bizConfirmed = [
  "payment received, thank you", "your payment has been confirmed", "welcome to the class", "you have been added to the group", "your registration is complete",
  "here is your receipt", "see you on monday", "we have received your payment, welcome aboard", "your slot is confirmed", "congratulations, you are enrolled",
];
const lost = [
  "i am no longer interested", "not interested", "it is too expensive for me", "i found another place", "i have decided not to go ahead", "i cannot afford it",
  "please i am not interested anymore", "i changed my mind", "i registered somewhere else", "no thanks", "maybe another time, not for me", "sorry i cannot continue",
  "the price is too high for me", "i have enrolled elsewhere", "i won't be joining",
];
const stop = [
  "stop", "STOP", "stop messaging me", "unsubscribe", "please remove me from your list", "do not message me again", "don't send me messages",
  "stop sending me messages", "remove my number", "i do not want to receive these messages", "leave me alone", "opt out", "please stop", "stop it",
];
const thanks = ["ok thanks", "okay", "thank you", "alright", "noted", "okay sir", "thanks", "k"];

function pick<T>(r: () => number, list: T[]): T {
  return list[Math.floor(r() * list.length)];
}
const fill = (s: string, r: () => number) => s.replace("{t}", pick(r, topics));
const c = (text: string): SortMessage => ({ fromMe: false, text });
const b = (text: string): SortMessage => ({ fromMe: true, text });

const builders: Record<SortLabel, (r: () => number) => SortMessage[]> = {
  // Someone said hello or asked a first question and nobody has answered yet.
  NEW: (r) => {
    const m = [c(r() < 0.5 ? pick(r, greetings) : fill(pick(r, askInfo), r))];
    if (r() < 0.2) m.push(c(fill(pick(r, askInfo), r)));
    return m;
  },
  // A live back-and-forth that hasn't reached a decision.
  ENGAGED: (r) => {
    const m = [c(fill(pick(r, askInfo), r)), b(fill(pick(r, bizAnswers), r)), c(pick(r, custQuestions))];
    if (r() < 0.7) m.push(b(fill(pick(r, bizAnswers), r)));
    if (r() < 0.5) m.push(c(pick(r, custQuestions)));
    if (r() < 0.2) m.push(c(pick(r, thanks)));
    return m;
  },
  // They need time, or went quiet after the business replied or pushed.
  FOLLOW_UP: (r) => {
    const m = [c(fill(pick(r, askInfo), r)), b(fill(pick(r, bizAnswers), r))];
    const style = r();
    if (style < 0.6) m.push(c(pick(r, thinking)));
    else if (style < 0.8) m.push(b(pick(r, bizPush)));
    else (m.push(c(pick(r, custQuestions))), m.push(b(fill(pick(r, bizAnswers), r))), m.push(b(pick(r, bizPush))));
    if (r() < 0.25) m.push(b(pick(r, bizPush)));
    return m;
  },
  CONVERTED: (r) => {
    const m = [c(fill(pick(r, askInfo), r)), b(fill(pick(r, bizAnswers), r))];
    if (r() < 0.6) m.push(c(pick(r, custQuestions)), b(fill(pick(r, bizAnswers), r)));
    m.push(c(pick(r, paid)));
    if (r() < 0.8) m.push(b(pick(r, bizConfirmed)));
    if (r() < 0.4) m.push(c(pick(r, thanks)));
    return m;
  },
  LOST: (r) => {
    const m = [c(fill(pick(r, askInfo), r)), b(fill(pick(r, bizAnswers), r))];
    if (r() < 0.4) m.push(b(pick(r, bizPush)));
    m.push(c(pick(r, lost)));
    if (r() < 0.4) m.push(b(pick(r, ["ok, thank you for your time", "no problem, let us know if you change your mind", "alright, noted"])));
    return m;
  },
  OPTED_OUT: (r) => {
    const m: SortMessage[] = r() < 0.6 ? [c(fill(pick(r, askInfo), r)), b(fill(pick(r, bizAnswers), r))] : [b(pick(r, bizPush))];
    m.push(c(pick(r, stop)));
    return m;
  },
};

export const LABELS = Object.keys(builders) as SortLabel[];

export function generateTrainingSet(perClass = 250, seed = 20261214): Example[] {
  const r = mulberry32(seed);
  const out: Example[] = [];
  for (const label of LABELS) for (let i = 0; i < perClass; i++) out.push({ label, messages: builders[label](r) });
  return out;
}
