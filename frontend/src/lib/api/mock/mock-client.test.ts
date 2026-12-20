import { beforeEach, describe, expect, it } from "vitest";
import { ApiError } from "../errors";
import { mockClient as api, mockControls, mockSettings } from "./mock-client";
import { BIZ_ISOLATION, BIZ_SKILLBOOST, DEMO_PASSWORD } from "./seed";
import type { SessionDTO } from "../types";

// No window in this test environment, so the mock is signed in as Amara (owner of Skillboost).
beforeEach(() => {
  mockSettings.latencyMs = 0;
  mockSettings.failNextRequest = false;
  mockControls.reset();
});

async function rejects(promise: Promise<unknown>): Promise<ApiError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof ApiError) return error;
    throw error;
  }
  throw new Error("expected the call to fail");
}

describe("mock backend follows backend/API.md", () => {
  it("rejects a wrong password with the backend's message", async () => {
    const error = await rejects(api.login({ email: "amara@example.com", password: "nope" }));
    expect(error.status).toBe(401);
    expect(error.code).toBe("INVALID_CREDENTIALS");
    expect(error.message).toBe("Email or password is incorrect");
    const session = (await api.login({ email: "AMARA@example.com", password: DEMO_PASSWORD })) as SessionDTO;
    expect(session.businesses.map((b) => b.slug)).toEqual(["skillboost", "isolation-test"]);
  });

  it("lists needs-a-person conversations first, with display state and last message", async () => {
    const page = await api.listConversations(BIZ_SKILLBOOST, { limit: 100 });
    const states = page.items.map((c) => c.state);
    expect(states.slice(0, 2)).toEqual(["NEEDS_PERSON", "NEEDS_PERSON"]);
    expect(states[2]).toBe("PERSON_HANDLING");
    expect(page.items.find((c) => c.lead.name === "Seyi Ogunleye")?.lastReplyFailed).toBe(true);
    expect(page.items.find((c) => c.lead.name === "Ifeoma Nwosu")?.handoffReason).toBe('Asked about "i have paid"');
  });

  it("filters by state, status and search like GET /conversations", async () => {
    expect((await api.listConversations(BIZ_SKILLBOOST, { state: "NEEDS_PERSON" })).items).toHaveLength(2);
    expect((await api.listConversations(BIZ_SKILLBOOST, { status: "FOLLOW_UP" })).items.every((c) => c.lead.status === "FOLLOW_UP")).toBe(true);
    expect((await api.listConversations(BIZ_SKILLBOOST, { search: "0105" })).items[0]?.lead.displayName).toBe("2348030000105");
  });

  it("keeps tenants apart: another business's conversation is not found", async () => {
    const error = await rejects(api.getConversation(BIZ_SKILLBOOST, "conv_iso_chinedu"));
    expect(error.status).toBe(404);
    // Amara is staff in the isolation business, so owner-only calls are forbidden there.
    expect((await rejects(api.deleteLead(BIZ_ISOLATION, "lead_iso_chinedu"))).status).toBe(403);
  });

  it("only accepts manual replies after take-over", async () => {
    expect((await rejects(api.sendMessage(BIZ_SKILLBOOST, "conv_ifeoma", "Hello"))).status).toBe(409);
    const taken = await api.takeOver(BIZ_SKILLBOOST, "conv_ifeoma");
    expect(taken.state).toBe("PERSON_HANDLING");
    const message = await api.sendMessage(BIZ_SKILLBOOST, "conv_ifeoma", "Hello Ifeoma");
    expect(message).toMatchObject({ kind: "message", senderType: "USER", sendState: "PENDING" });
    const detail = await api.getConversation(BIZ_SKILLBOOST, "conv_ifeoma");
    expect(detail.timeline.some((i) => i.kind === "event" && i.type === "TAKEN_OVER")).toBe(true);
  });

  it("requires an owner and a due date for Follow-up, and clears the date when leaving it", async () => {
    const error = await rejects(api.updateLead(BIZ_SKILLBOOST, "lead_ngozi", { status: "FOLLOW_UP" }));
    expect(error.message).toBe("A follow-up needs an assigned person and a due date");
    const done = await api.updateLead(BIZ_SKILLBOOST, "lead_emeka", { status: "ENGAGED" });
    expect(done.followUpDueAt).toBeNull();
    expect(done.statusSetBy?.name).toBe("Amara Okafor");
  });

  it("matches the founder's replies by keyword and refuses duplicate keywords", async () => {
    const result = await api.testReply(BIZ_SKILLBOOST, "Can I get more info on your Data Analytics Training? How do I register?");
    expect(result.outcome).toBe("replies");
    expect(result.messages[0]?.title).toBe("Data Analytics Training");
    expect(result.messages[0]?.text).toContain("https://skillboostafrica.com/data");
    expect((await api.testReply(BIZ_SKILLBOOST, "I have paid")).outcome).toBe("handoff");
    expect((await api.testReply(BIZ_SKILLBOOST, "hello")).outcome).toBe("menu");

    const error = await rejects(
      api.createReply(BIZ_SKILLBOOST, { title: "Excel", body: "Excel class", menuLabel: "Excel", keywords: ["Power BI"] }),
    );
    expect(error.status).toBe(409);
    expect(error.message).toBe('"power bi" is already used by "Data Analytics Training"');
  });

  it("exports CSV with a BOM, the backend's columns and only matching leads", async () => {
    const csv = await api.exportLeadsCsv(BIZ_SKILLBOOST, { status: "CONVERTED" });
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    const rows = csv.slice(1).split("\r\n");
    expect(rows[0]).toBe("Name,WhatsApp name,Phone,Status,Assignee,Follow-up due,Courses asked about,Source,First contact,Last message,Notes");
    expect(rows).toHaveLength(2);
    expect(rows[1]).toContain("Bola Ahmed");
  });
});
