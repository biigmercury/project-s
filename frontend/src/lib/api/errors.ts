/**
 * Backend errors look like { "error": { "code": string, "message": string } }
 * (backend/src/api/http.ts). Validation messages are "field: message".
 */
export type ApiErrorCode =
  | "UNAUTHENTICATED"
  | "INVALID_CREDENTIALS"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "CONFLICT"
  | "CONVERSATION_LOCKED"
  | "VALIDATION_FAILED"
  | "RATE_LIMITED"
  | "NETWORK_ERROR"
  | "TIMEOUT"
  | "SERVER_ERROR";

export class ApiError extends Error {
  readonly status: number;
  readonly code: ApiErrorCode;
  /** Seconds to wait, from Retry-After on 429. */
  readonly retryAfter: number | null;

  constructor(status: number, code: ApiErrorCode, message: string, retryAfter: number | null = null) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.retryAfter = retryAfter;
  }

  /** 403 and 404 are both shown as "not found" so we never confirm another tenant's IDs exist. */
  get isNotAccessible(): boolean {
    if (this.code === "CONVERSATION_LOCKED") return false;
    return this.status === 403 || this.status === 404;
  }

  /**
   * The field a 400 is about, from "field: message" (e.g. "assigneeId"), and the
   * message without the prefix. null when the message isn't field-specific.
   */
  get field(): { name: string; message: string } | null {
    if (this.code !== "VALIDATION_FAILED") return null;
    const match = /^([\w.]+): (.+)$/.exec(this.message);
    return match ? { name: match[1]!, message: match[2]! } : null;
  }
}

export function codeFor(status: number, backendCode?: string): ApiErrorCode {
  if (backendCode === "invalid_credentials") return "INVALID_CREDENTIALS";
  if (backendCode?.toLowerCase() === "conversation_locked") return "CONVERSATION_LOCKED";
  if (status === 401) return "UNAUTHENTICATED";
  if (status === 403) return "FORBIDDEN";
  if (status === 404) return "NOT_FOUND";
  if (status === 409) return "CONFLICT";
  if (status === 400 || status === 422) return "VALIDATION_FAILED";
  if (status === 429) return "RATE_LIMITED";
  return "SERVER_ERROR";
}

export function isApiError(error: unknown): error is ApiError {
  return error instanceof ApiError;
}

/** User-facing copy for an error. Never surfaces raw stack traces or internals. */
export function describeError(error: unknown): string {
  if (!isApiError(error)) return "Something went wrong. Please try again.";
  switch (error.code) {
    case "UNAUTHENTICATED":
      return "Your session has expired. Sign in again to continue.";
    case "INVALID_CREDENTIALS":
      return "Email or password is incorrect.";
    case "FORBIDDEN":
      return error.message || "You don't have permission to do that in this workspace.";
    case "NOT_FOUND":
      return "We couldn't find that in this workspace.";
    case "RATE_LIMITED":
      return error.message || "Too many requests. Wait a moment and try again.";
    case "NETWORK_ERROR":
      return "Can't reach the server. Check your connection and try again.";
    case "TIMEOUT":
      return "The server took too long to answer. It may still be starting up. Try again in a moment.";
    case "VALIDATION_FAILED":
      return error.field?.message ?? error.message;
    case "CONFLICT":
    case "CONVERSATION_LOCKED":
      return error.message;
    default:
      return "The server had a problem. Please try again.";
  }
}
