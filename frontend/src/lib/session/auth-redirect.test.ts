import { describe, expect, it } from "vitest";
import { DEFAULT_AFTER_SIGN_IN, safeCallbackPath, signInHref } from "./auth-redirect";

describe("safeCallbackPath", () => {
  it("keeps same-origin paths with query and hash", () => {
    expect(safeCallbackPath("/conversations/conv_kemi?tab=details#end")).toBe(
      "/conversations/conv_kemi?tab=details#end",
    );
  });

  it.each([
    [null],
    [undefined],
    [""],
    ["https://evil.example/phish"],
    ["//evil.example"],
    ["/\\evil.example"],
    ["javascript:alert(1)"],
    ["dashboard"],
    ["/sign-in"],
    ["/sign-in?callbackUrl=/x"],
  ])("falls back to the dashboard for %j", (raw) => {
    expect(safeCallbackPath(raw)).toBe(DEFAULT_AFTER_SIGN_IN);
  });
});

describe("signInHref", () => {
  it("adds an encoded callbackUrl only when it isn't the default", () => {
    expect(signInHref("/follow-ups?who=mine")).toBe("/sign-in?callbackUrl=%2Ffollow-ups%3Fwho%3Dmine");
    expect(signInHref("/dashboard")).toBe("/sign-in");
    expect(signInHref("https://evil.example")).toBe("/sign-in");
    expect(signInHref()).toBe("/sign-in");
  });
});
