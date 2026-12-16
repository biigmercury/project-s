import { describe, expect, it } from "vitest";
import { CONFIDENCE_THRESHOLD, sortChat, type SortMessage } from "./sorter.js";
import { generateTrainingSet } from "./training.js";

const c = (text: string): SortMessage => ({ fromMe: false, text });
const b = (text: string): SortMessage => ({ fromMe: true, text });

// Hand-written chats the training data was not built from word for word.
const CASES: [string, SortMessage[], string][] = [
  ["a bare hello", [c("Hello")], "NEW"],
  ["a first question nobody answered", [c("how much is the data analytics course")], "NEW"],
  ["paid and confirmed", [c("how much is it"), b("It is 50,000 naira"), c("I have paid, see receipt"), b("Payment received, welcome")], "CONVERTED"],
  ["says they sent the money", [b("The fee is 75,000"), c("ok i just sent the money")], "CONVERTED"],
  ["too expensive", [c("price?"), b("50k"), c("that's too expensive, not interested")], "LOST"],
  ["went with someone else", [c("what is the fee"), b("it is 60k"), c("i registered somewhere else")], "LOST"],
  ["will think about it", [c("please send details"), b("here are the details"), c("let me think about it and get back to you")], "FOLLOW_UP"],
  ["business chased, no reply", [c("hello i want to know about your training"), b("Hello, sure. We start Monday."), b("Just checking in on your enquiry")], "FOLLOW_UP"],
  ["mid conversation", [c("when does the class start"), b("next monday"), c("is there a certificate"), b("yes")], "ENGAGED"],
  ["stop", [b("offer ends friday"), c("stop")], "OPTED_OUT"],
  ["asks to be removed", [c("please remove me from your list")], "OPTED_OUT"],
  ["do not message", [b("hi"), c("Don't message me again")], "OPTED_OUT"],
];

describe("chat sorter", () => {
  it.each(CASES)("%s", (_name, messages, expected) => {
    const r = sortChat(messages);
    expect(r.status).toBe(expected);
    expect(r.confidence).toBeGreaterThanOrEqual(CONFIDENCE_THRESHOLD);
  });

  it("is not sure about text it has never seen", () => {
    expect(sortChat([c("zzz qqq")]).confidence).toBeLessThan(CONFIDENCE_THRESHOLD);
    expect(sortChat([c("abeg how much be the course"), b("na 50k"), c("make i dey think am first")]).confidence).toBeLessThan(CONFIDENCE_THRESHOLD + 0.2);
    expect(sortChat([]).confidence).toBeLessThan(CONFIDENCE_THRESHOLD);
  });

  it("looks only at the last few messages and ignores blanks", () => {
    const old = Array.from({ length: 30 }, (_, i) => (i % 2 ? b("sure") : c("hello")));
    expect(sortChat([c("stop messaging me"), ...old, c("i have paid"), b("received, welcome")]).status).toBe("CONVERTED");
    expect(sortChat([c("   "), b("")]).status).toBe("NEW");
  });

  it("opt-out wording is always caught, even after a purchase", () => {
    expect(sortChat([c("i have paid"), b("welcome"), c("unsubscribe")]).status).toBe("OPTED_OUT");
  });

  it("learns its own training data (sanity check)", () => {
    const sample = generateTrainingSet(40, 7);
    const right = sample.filter((e) => sortChat(e.messages).status === e.label).length;
    expect(right / sample.length).toBeGreaterThan(0.85);
  });

  it("training data is repeatable", () => {
    expect(generateTrainingSet(5, 1)).toEqual(generateTrainingSet(5, 1));
  });
});
