import { describe, expect, it, vi } from "vitest";
import { serialize, typingDelayMs, withRetry } from "./send.js";

describe("withRetry", () => {
  it("retries transient failures then succeeds", async () => {
    const fn = vi.fn().mockRejectedValueOnce(new Error("a")).mockRejectedValueOnce(new Error("b")).mockResolvedValue("ok");
    await expect(withRetry(fn, [1, 1, 1])).resolves.toBe("ok");
    expect(fn).toHaveBeenCalledTimes(3);
  });
  it("gives up after the first attempt plus 3 retries", async () => {
    const fn = vi.fn().mockRejectedValue(new Error("down"));
    await expect(withRetry(fn, [1, 1, 1])).rejects.toThrow("down");
    expect(fn).toHaveBeenCalledTimes(4);
  });
});

describe("serialize", () => {
  it("runs sends for one business one at a time, in order", async () => {
    const order: string[] = [];
    const task = (id: string, ms: number) => () =>
      new Promise<void>((r) => setTimeout(() => (order.push(id), r()), ms));
    await Promise.all([serialize("biz-a", task("1", 30)), serialize("biz-a", task("2", 1))]);
    expect(order).toEqual(["1", "2"]);
  });
  it("keeps going after a failed send", async () => {
    const failed = serialize("biz-b", async () => {
      throw new Error("x");
    });
    await expect(failed).rejects.toThrow("x");
    await expect(serialize("biz-b", async () => "next")).resolves.toBe("next");
  });
});

describe("typingDelayMs", () => {
  it("is between 0.8s and 2.5s", () => {
    expect(typingDelayMs("")).toBe(800);
    expect(typingDelayMs("x".repeat(5000))).toBe(2500);
  });
});
