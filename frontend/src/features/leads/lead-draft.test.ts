import { describe, expect, it } from "vitest";
import { makeLead } from "@/test/fixtures";
import { draftChanges, draftFromLead } from "./lead-draft";

describe("draftChanges", () => {
  it("is empty when only the server copy changed (e.g. the backend moved New to Engaged)", () => {
    const base = draftFromLead(makeLead({ status: "NEW" }));
    const draft = { ...base }; // user touched nothing
    const remote = draftFromLead(makeLead({ status: "ENGAGED" }));
    expect(draftChanges(draft, base)).toEqual({});
    // The old check compared with the server copy and would have sent status: NEW back.
    expect(draftChanges(draft, remote)).toEqual({ status: "NEW" });
  });

  it("sends only the fields the user edited", () => {
    const base = draftFromLead(makeLead({ status: "NEW", notes: null }));
    expect(draftChanges({ ...base, notes: "Called, will pay Friday" }, base)).toEqual({
      notes: "Called, will pay Friday",
    });
  });

  it("clears text fields to null and ignores whitespace-only edits", () => {
    const base = draftFromLead(makeLead({ name: "Ada", source: "Instagram" }));
    expect(draftChanges({ ...base, name: "  Ada " }, base)).toEqual({});
    expect(draftChanges({ ...base, source: "  " }, base)).toEqual({ source: null });
  });
});
