import type { ApiClient, ConversationListQuery, ExportQuery } from "./contract";
import { ApiError, codeFor } from "./errors";

/**
 * ApiClient for the project-s backend (backend/API.md). The session is an
 * httpOnly `sb_session` cookie, so every request sends credentials; the
 * backend's CORS_ORIGIN must list this app's origin.
 */

export const API_BASE_URL = (process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:4000").replace(/\/$/, "");

interface ErrorBody {
  error?: { code?: string; message?: string };
}

/**
 * Long enough for the free Render plan to wake up from sleep (30–60 s), short
 * enough that a hung request ends in "Try again" instead of an endless skeleton.
 */
const REQUEST_TIMEOUT_MS = 75_000;

async function send(path: string, init?: RequestInit): Promise<Response> {
  let response: Response;
  const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
  const signal = init?.signal ? AbortSignal.any([init.signal, timeout]) : timeout;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...init,
      signal,
      credentials: "include",
      headers: {
        Accept: "application/json",
        ...(typeof init?.body === "string" ? { "Content-Type": "application/json" } : {}),
        ...init?.headers,
      },
    });
  } catch (error) {
    if (timeout.aborted) throw new ApiError(0, "TIMEOUT", "Request timed out");
    if (init?.signal?.aborted) throw error; // the caller cancelled (e.g. React Query): pass it through
    throw new ApiError(0, "NETWORK_ERROR", "Network request failed");
  }
  if (!response.ok) {
    let body: ErrorBody = {};
    try {
      body = (await response.json()) as ErrorBody;
    } catch {
      // Non-JSON error body; fall back to the status code.
    }
    const retryAfter = Number(response.headers.get("Retry-After")) || null;
    throw new ApiError(
      response.status,
      codeFor(response.status, body.error?.code),
      body.error?.message ?? response.statusText,
      retryAfter,
    );
  }
  return response;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await send(path, init);
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

const json = (method: string, body?: unknown): RequestInit => ({
  method,
  ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
});

const biz = (businessId: string) => `/businesses/${encodeURIComponent(businessId)}`;
const enc = encodeURIComponent;

function qs(params: Record<string, string | number | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "") search.set(key, String(value));
  }
  const s = search.toString();
  return s ? `?${s}` : "";
}

function conversationQuery(q: ConversationListQuery): string {
  return qs({
    search: q.search,
    assignee: q.assignee,
    since: q.since,
    status: q.status,
    state: q.state,
    optIn: q.optIn,
    listId: q.listId,
    limit: q.limit,
    cursor: q.cursor,
  });
}

function exportQuery(q: ExportQuery): string {
  return qs({
    ids: q.ids?.length ? q.ids.join(",") : undefined,
    status: q.status,
    includeMessages: q.includeMessages ? "true" : undefined,
  });
}

export const httpClient: ApiClient = {
  login: (input) => request("/auth/login", json("POST", input)),
  verifyLogin: (input) => request("/auth/login/verify", json("POST", input)),
  logout: () => request("/auth/logout", json("POST")),
  getSession: () => request("/auth/me"),
  updateProfile: (input) => request("/auth/me", json("PATCH", input)),
  completeTour: () => request("/auth/me", json("PATCH", { tourCompleted: true })),
  changePassword: (input) => request("/auth/change-password", json("POST", input)),
  signUp: (input) => request("/auth/signup", json("POST", input)),
  verifyEmail: (input) => request("/auth/verify-email", json("POST", input)),
  resendCode: (input) => request("/auth/resend-code", json("POST", input)),
  forgotPassword: (input) => request("/auth/forgot-password", json("POST", input)),
  resetPassword: (input) => request("/auth/reset-password", json("POST", input)),
  googleSignInUrl: (returnTo) => `${API_BASE_URL}/auth/google${qs({ returnTo })}`,
  createBusiness: (input) => request("/businesses", json("POST", input)),
  getInvite: (token) => request(`/invites/${enc(token)}`),
  acceptInvite: (token, input) => request(`/invites/${enc(token)}/accept`, json("POST", input)),

  listConversations: (b, q) => request(`${biz(b)}/conversations${conversationQuery(q)}`),
  getConversationSummary: (b) => request(`${biz(b)}/conversations/summary`),
  getConversation: (b, id) => request(`${biz(b)}/conversations/${enc(id)}`),
  takeOver: (b, id) => request(`${biz(b)}/conversations/${enc(id)}/take-over`, json("POST")),
  resume: (b, id) => request(`${biz(b)}/conversations/${enc(id)}/resume`, json("POST")),
  handBack: (b, id) => request(`${biz(b)}/conversations/${enc(id)}/hand-back`, json("POST")),
  closeConversation: (b, id) => request(`${biz(b)}/conversations/${enc(id)}/close`, json("POST")),
  reopenConversation: (b, id) => request(`${biz(b)}/conversations/${enc(id)}/reopen`, json("POST")),
  sendMessage: (b, id, text) => request(`${biz(b)}/conversations/${enc(id)}/messages`, json("POST", { text })),
  retryMessage: (b, id, messageId) =>
    request(`${biz(b)}/conversations/${enc(id)}/messages/${enc(messageId)}/retry`, json("POST")),

  updateLead: (b, id, input) => request(`${biz(b)}/leads/${enc(id)}`, json("PATCH", input)),
  deleteLead: (b, id) => request(`${biz(b)}/leads/${enc(id)}`, json("DELETE")),
  listFollowUps: (b, q) => request(`${biz(b)}/leads/follow-ups${qs({ assignee: q.assignee })}`),
  exportLeadsCsv: async (b, q) => (await send(`${biz(b)}/leads/export.csv${exportQuery(q)}`)).text(),
  exportChatCsv: async (b, id) => (await send(`${biz(b)}/leads/${enc(id)}/export.csv`)).text(),

  listMembers: (b) => request(`${biz(b)}/members`),
  inviteMember: (b, input) => request(`${biz(b)}/members/invite`, json("POST", input)),
  resendInvite: (b, id) => request(`${biz(b)}/members/${enc(id)}/resend-invite`, json("POST")),
  updateMember: (b, id, input) => request(`${biz(b)}/members/${enc(id)}`, json("PATCH", input)),
  removeMember: (b, id) => request(`${biz(b)}/members/${enc(id)}`, json("DELETE")),
  listRoles: (b) => request(`${biz(b)}/roles`),
  createRole: (b, input) => request(`${biz(b)}/roles`, json("POST", input)),
  updateRole: (b, id, input) => request(`${biz(b)}/roles/${enc(id)}`, json("PATCH", input)),
  deleteRole: (b, id) => request(`${biz(b)}/roles/${enc(id)}`, json("DELETE")),

  listNotifications: (b, q) => request(`${biz(b)}/notifications${qs({ unread: q.unread ? "true" : undefined })}`),
  markNotificationsRead: (b, input) => request(`${biz(b)}/notifications/read`, json("POST", input)),
  getNotificationSettings: (b) => request(`${biz(b)}/notifications/settings`),
  updateNotificationSettings: (b, input) => request(`${biz(b)}/notifications/settings`, json("PATCH", input)),
  getPushPublicKey: async () => (await request<{ key: string | null }>("/push/public-key")).key,
  savePushSubscription: (subscription) => request("/push/subscribe", json("POST", subscription)),
  deletePushSubscription: (endpoint) => request("/push/subscribe", json("DELETE", { endpoint })),

  listContacts: (b, q) =>
    request(`${biz(b)}/contacts${qs({ search: q.search, listId: q.listId, optIn: q.optIn, limit: q.limit, cursor: q.cursor })}`),
  listContactLists: (b) => request(`${biz(b)}/lists`),
  createContactList: (b, input) => request(`${biz(b)}/lists`, json("POST", input)),
  renameContactList: (b, id, input) => request(`${biz(b)}/lists/${enc(id)}`, json("PATCH", input)),
  deleteContactList: (b, id) => request(`${biz(b)}/lists/${enc(id)}`, json("DELETE")),
  previewImport: (b, file) => {
    const form = new FormData();
    form.append("file", file);
    return request(`${biz(b)}/contacts/import/preview`, { method: "POST", body: form });
  },
  confirmImport: (b, input) => request(`${biz(b)}/contacts/import/confirm`, json("POST", input)),

  getSync: (b) => request(`${biz(b)}/sync`),
  startSync: (b, input) => request(`${biz(b)}/sync`, json("POST", input)),
  cancelSync: (b) => request(`${biz(b)}/sync/cancel`, json("POST", {})),
  listReview: (b) => request(`${biz(b)}/sync/review`),
  resolveReview: (b, leadId, input) => request(`${biz(b)}/sync/review/${enc(leadId)}`, json("POST", input)),

  listScheduled: (b, q) => request(`${biz(b)}/scheduled${qs({ leadId: q.leadId, state: q.state })}`),
  scheduleMessage: (b, input) => request(`${biz(b)}/scheduled`, json("POST", input)),
  updateScheduled: (b, id, input) => request(`${biz(b)}/scheduled/${enc(id)}`, json("PATCH", input)),
  cancelScheduled: (b, id) => request(`${biz(b)}/scheduled/${enc(id)}/cancel`, json("POST")),

  listBroadcasts: (b) => request(`${biz(b)}/broadcasts`),
  getBroadcast: (b, id) => request(`${biz(b)}/broadcasts/${enc(id)}`),
  estimateBroadcast: (b, input) => request(`${biz(b)}/broadcasts/estimate`, json("POST", input)),
  sendBroadcast: (b, input) => request(`${biz(b)}/broadcasts`, json("POST", input)),
  pauseBroadcast: (b, id) => request(`${biz(b)}/broadcasts/${enc(id)}/pause`, json("POST")),
  resumeBroadcast: (b, id) => request(`${biz(b)}/broadcasts/${enc(id)}/resume`, json("POST")),

  getBilling: (b, month) => request(`${biz(b)}/billing${qs({ month })}`),
  setSpendLimit: (b, input) => request(`${biz(b)}/billing/limit`, json("PUT", input)),

  listNumbers: (b) => request(`${biz(b)}/whatsapp/numbers`),
  addNumber: (b, input) => request(`${biz(b)}/whatsapp/numbers`, json("POST", input)),

  listReplies: (b) => request(`${biz(b)}/replies`),
  createReply: (b, input) => request(`${biz(b)}/replies`, json("POST", input)),
  updateReply: (b, id, input) => request(`${biz(b)}/replies/${enc(id)}`, json("PATCH", input)),
  deleteReply: (b, id) => request(`${biz(b)}/replies/${enc(id)}`, json("DELETE")),
  setReplyOrder: (b, order) => request(`${biz(b)}/replies/order`, json("PUT", { order })),
  testReply: (b, text) => request(`${biz(b)}/replies/test`, json("POST", { text })),
  getSettings: (b) => request(`${biz(b)}/settings`),
  updateSettings: (b, input) => request(`${biz(b)}/settings`, json("PATCH", input)),

  getWhatsApp: (b) => request(`${biz(b)}/whatsapp`),
  whatsAppAction: async (b, action) => {
    await request(`${biz(b)}/whatsapp/${action}`, json("POST"));
  },
  pairWhatsApp: async (b, phone) => {
    await request(`${biz(b)}/whatsapp/pair`, json("POST", { phone }));
  },

  getStats: (b, period) => request(`${biz(b)}/stats${qs({ period })}`),
  listUnmatched: (b, limit) => request(`${biz(b)}/stats/unmatched${qs({ limit })}`),
};

/** SSE stream of change notices (ids only); see hooks/use-live-updates. */
export function eventsUrl(businessId: string): string {
  return `${API_BASE_URL}${biz(businessId)}/events`;
}
