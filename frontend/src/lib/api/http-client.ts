import { requestSignInLink, signOut } from "./auth-client";
import type { ApiClient, LeadListQuery } from "./contract";
import { ApiError, codeForStatus } from "./errors";

/**
 * Fetch-based implementation of ApiClient against the backend's Next.js API
 * routes. Endpoint paths are ASSUMPTIONS until confirmed — see docs/api-contract.md.
 */

const BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL ?? "/api";

interface ErrorBody {
  error?: { code?: string; message?: string; fields?: Record<string, string> };
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${BASE_URL}${path}`, {
      ...init,
      credentials: "same-origin",
      headers: {
        Accept: "application/json",
        ...(init?.body ? { "Content-Type": "application/json" } : {}),
        ...init?.headers,
      },
    });
  } catch {
    throw new ApiError(0, "NETWORK_ERROR", "Network request failed");
  }

  if (!response.ok) {
    let body: ErrorBody = {};
    try {
      body = (await response.json()) as ErrorBody;
    } catch {
      // Non-JSON error body; fall back to the status code.
    }
    throw new ApiError(
      response.status,
      codeForStatus(response.status),
      body.error?.message ?? response.statusText,
      body.error?.fields,
    );
  }

  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

function biz(businessId: string): string {
  return `/businesses/${encodeURIComponent(businessId)}`;
}

function leadQueryString(query: LeadListQuery): string {
  const params = new URLSearchParams();
  if (query.statuses?.length) params.set("status", query.statuses.join(","));
  if (query.assignee) params.set("assignee", query.assignee);
  if (query.attention) params.set("attention", query.attention);
  if (query.followUp) params.set("queue", "follow_up");
  if (query.activityFrom) params.set("activityFrom", query.activityFrom);
  if (query.activityTo) params.set("activityTo", query.activityTo);
  if (query.search) params.set("q", query.search);
  if (query.cursor) params.set("cursor", query.cursor);
  if (query.limit) params.set("limit", String(query.limit));
  const qs = params.toString();
  return qs ? `?${qs}` : "";
}

export const httpClient: ApiClient = {
  getSession: () => request("/me"),
  requestSignInLink,
  signOut,

  listMembers: (businessId) => request(`${biz(businessId)}/members`),

  listLeads: (businessId, query) => request(`${biz(businessId)}/leads${leadQueryString(query)}`),

  updateLead: (businessId, leadId, input) =>
    request(`${biz(businessId)}/leads/${encodeURIComponent(leadId)}`, {
      method: "PATCH",
      body: JSON.stringify(input),
    }),

  getConversation: (businessId, conversationId) =>
    request(`${biz(businessId)}/conversations/${encodeURIComponent(conversationId)}`),

  listMessages: (businessId, conversationId) =>
    request(`${biz(businessId)}/conversations/${encodeURIComponent(conversationId)}/messages`),

  listHandoffEvents: (businessId, conversationId) =>
    request(`${biz(businessId)}/conversations/${encodeURIComponent(conversationId)}/handoffs`),

  takeOverConversation: (businessId, conversationId) =>
    request(`${biz(businessId)}/conversations/${encodeURIComponent(conversationId)}/takeover`, {
      method: "POST",
    }),

  resumeAutomation: (businessId, conversationId) =>
    request(`${biz(businessId)}/conversations/${encodeURIComponent(conversationId)}/resume`, {
      method: "POST",
    }),

  sendMessage: (businessId, conversationId, input) =>
    request(`${biz(businessId)}/conversations/${encodeURIComponent(conversationId)}/messages`, {
      method: "POST",
      body: JSON.stringify(input),
    }),

  retryMessage: (businessId, conversationId, messageId) =>
    request(
      `${biz(businessId)}/conversations/${encodeURIComponent(conversationId)}/messages/${encodeURIComponent(messageId)}/retry`,
      { method: "POST" },
    ),

  getBusinessContext: (businessId) => request(`${biz(businessId)}/ai-context`),

  updateBusinessContext: (businessId, input) =>
    request(`${biz(businessId)}/ai-context`, { method: "PUT", body: JSON.stringify(input) }),
};
