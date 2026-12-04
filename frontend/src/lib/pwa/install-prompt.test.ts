import { describe, expect, it } from "vitest";
import { detectInstallMethod } from "./install-prompt";

const UA = {
  iphone:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1",
  ipadAsMac:
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15",
  macSafari:
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15",
  macChrome:
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  android:
    "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
  firefox: "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0",
};

const base = { maxTouchPoints: 0, standalone: false, hasPrompt: false, installed: false };

describe("detectInstallMethod", () => {
  it("uses the browser's install dialog when it has offered one", () => {
    expect(detectInstallMethod({ ...base, userAgent: UA.android, hasPrompt: true })).toBe("prompt");
  });

  it("shows nothing once installed or when running as the app", () => {
    expect(detectInstallMethod({ ...base, userAgent: UA.android, hasPrompt: true, standalone: true })).toBeNull();
    expect(detectInstallMethod({ ...base, userAgent: UA.iphone, installed: true })).toBeNull();
  });

  it("gives Share-menu steps on iPhone and iPad", () => {
    expect(detectInstallMethod({ ...base, userAgent: UA.iphone, maxTouchPoints: 5 })).toBe("ios");
    expect(detectInstallMethod({ ...base, userAgent: UA.ipadAsMac, maxTouchPoints: 5 })).toBe("ios");
  });

  it("gives Add to Dock steps in Safari on a Mac", () => {
    expect(detectInstallMethod({ ...base, userAgent: UA.macSafari })).toBe("mac-safari");
  });

  it("offers nothing where install isn't available yet", () => {
    expect(detectInstallMethod({ ...base, userAgent: UA.macChrome })).toBeNull();
    expect(detectInstallMethod({ ...base, userAgent: UA.android })).toBeNull();
    expect(detectInstallMethod({ ...base, userAgent: UA.firefox })).toBeNull();
  });
});
