import { describe, expect, it } from "vitest";
import { buildMenuText, decide, normalize, type LibraryReply, type MatchSettings, type MatchState } from "./matcher.js";
import { skillboostReplies } from "../../prisma/seed-data/skillboost.js";

const library: LibraryReply[] = skillboostReplies.map((r) => ({
  id: r.key,
  title: r.title,
  menuLabel: r.menuLabel,
  menuOrder: r.menuOrder,
  priority: 0,
  keywords: r.keywords,
}));

const settings: MatchSettings = {
  handoffKeywords: ["agent", "human", "person", "speak to someone", "customer care", "payment", "i have paid", "i've paid", "refund"],
  optOutKeywords: ["stop", "unsubscribe"],
  greetingKeywords: ["hi", "hello", "hey", "good morning", "good afternoon", "good evening"],
  maxRepliesPerMessage: 3,
};

const fresh: MatchState = { menuSentRecently: false, recentlySentReplyIds: new Set() };
const afterMenu: MatchState = { menuSentRecently: true, recentlySentReplyIds: new Set() };

const replyIds = (text: string, state = fresh) => {
  const d = decide(text, library, settings, state);
  return d.type === "replies" ? d.matches.map((m) => m.replyId) : d.type;
};

describe("normalize", () => {
  it("lowercases, strips punctuation and collapses spaces", () => {
    expect(normalize("  Hello!!  Can I get   INFO?? ")).toBe("hello can i get info");
    expect(normalize("I've paid")).toBe("ive paid");
    expect(normalize("make.com")).toBe("make com");
  });
});

// The PRD success measure: realistic inquiries trigger the right reply or the menu, never the wrong course.
describe("Skillboost inquiry test set", () => {
  const cases: [string, string | string[]][] = [
    ["Hello! Can I get more info on your Data Analytics Training? How Do I Register?", ["data"]],
    ["data analytics", ["data"]],
    ["I want to learn data analysis", ["data"]],
    ["how much is the data analyst course", ["data"]],
    ["Do you teach Power BI?", ["data"]],
    ["powerbi training", ["data"]],
    ["analytics class details pls", ["data"]],
    ["DATA ANALYTICS!!!", ["data"]],
    ["Cybersecurity training details", ["cybersecurity"]],
    ["cyber security", ["cybersecurity"]],
    ["I'm interested in cyber", ["cybersecurity"]],
    ["do you have ethical hacking course", ["cybersecurity"]],
    ["How long is the hacking class?", ["cybersecurity"]],
    ["AI automation", ["ai-automation"]],
    ["tell me about the automation course", ["ai-automation"]],
    ["I want to learn n8n", ["ai-automation"]],
    ["Do you teach make.com?", ["ai-automation"]],
    ["web development", ["web"]],
    ["I want to be a web developer", ["web"]],
    ["web dev class", ["web"]],
    ["How do I learn to build a website", ["web"]],
    ["frontend course", ["web"]],
    ["front-end training fee", ["web"]],
    ["web design", ["web"]],
    ["basic computer", ["basic-computer"]],
    ["Basic Computer Training details", ["basic-computer"]],
    ["computer appreciation class", ["basic-computer"]],
    ["computer training for beginners", ["basic-computer"]],
    ["I want to learn typing", ["basic-computer"]],
    ["Do you teach Microsoft Word?", ["basic-computer"]],
    ["ms word classes", ["basic-computer"]],
    ["computer course for my mum", ["basic-computer"]],
    ["Info on data analytics and cybersecurity please", ["data", "cybersecurity"]],
    ["web development or ai automation, which is better?", ["web", "ai-automation"]],
    ["hi", "menu"],
    ["Hello", "menu"],
    ["Good morning", "menu"],
    ["What courses do you have?", "menu"],
    ["how do I register", "menu"],
    ["?", "none"],
    ["I want to speak to someone", "handoff"],
    ["Can I talk to a human", "handoff"],
    ["I have paid", "handoff"],
    ["I've paid for the data analytics course", "handoff"],
    ["how do I make payment", "handoff"],
    ["customer care number?", "handoff"],
    ["I want a refund", "handoff"],
    ["STOP", "opt_out"],
    ["unsubscribe", "opt_out"],
    ["which bus stop is closest to your office", "menu"],
  ];

  it("has at least 50 cases", () => expect(cases.length).toBeGreaterThanOrEqual(50));

  it.each(cases)("%s", (text, expected) => {
    expect(replyIds(text)).toEqual(expected);
  });
});

describe("menu", () => {
  it("lists active replies by number", () => {
    expect(buildMenuText("Reply with a number:", library)).toBe(
      "Reply with a number:\n\n1. Data Analytics\n2. Cybersecurity\n3. AI Automation\n4. Web Development\n5. Basic Computer Training",
    );
  });

  it("maps a menu number to the matching reply", () => {
    expect(replyIds("1", afterMenu)).toEqual(["data"]);
    expect(replyIds("5", afterMenu)).toEqual(["basic-computer"]);
  });

  it("does not treat an out-of-range number as a menu pick", () => {
    expect(replyIds("9", afterMenu)).toBe("handoff");
  });

  it("hands off when nothing matches after the menu was sent", () => {
    const d = decide("what time do you close", library, settings, afterMenu);
    expect(d).toMatchObject({ type: "handoff", reason: "Message not understood after the menu was sent" });
  });

  it("stays quiet on a repeated greeting after the menu", () => {
    expect(decide("hello", library, settings, afterMenu)).toMatchObject({ type: "none", reason: "greeting_after_menu" });
  });
});

describe("cooldown", () => {
  it("does not resend a reply sent recently", () => {
    const state: MatchState = { menuSentRecently: false, recentlySentReplyIds: new Set(["data"]) };
    expect(decide("data analytics", library, settings, state)).toEqual({ type: "none", reason: "cooldown", suppressed: ["data"] });
  });

  it("still sends the other replies when only some are in cooldown", () => {
    const state: MatchState = { menuSentRecently: false, recentlySentReplyIds: new Set(["data"]) };
    expect(decide("data analytics and cybersecurity", library, settings, state)).toEqual({
      type: "replies",
      matches: [{ replyId: "cybersecurity", keyword: "cybersecurity" }],
      suppressed: ["data"],
    });
  });
});

describe("limits and priority", () => {
  it("caps the number of replies per message", () => {
    const d = decide("data analytics, cyber, automation, web dev and typing", library, { ...settings, maxRepliesPerMessage: 3 }, fresh);
    expect(d.type === "replies" && d.matches.length).toBe(3);
  });

  it("orders by priority first", () => {
    const boosted = library.map((r) => (r.id === "basic-computer" ? { ...r, priority: 10 } : r));
    const d = decide("data analytics or typing", boosted, settings, fresh);
    expect(d.type === "replies" && d.matches[0].replyId).toBe("basic-computer");
  });
});
