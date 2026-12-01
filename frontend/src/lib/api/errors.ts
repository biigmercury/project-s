/**
 * ASSUMPTION: error responses use the shape
 *   { "error": { "code": string, "message": string, "fields"?: Record<string, string> } }
 * with a meaningful HTTP status code.
 */
export type ApiErrorCode =
  | "UNAUTHENTICATED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "CONFLICT"
  | "VALIDATION_FAILED"
  | "RATE_LIMITED"
  | "NETWORK_ERROR"
  | "SERVER_ERROR";

export class ApiError extends Error {
  readonly status: number;
  readonly code: ApiErrorCode;
  readonly fields: Record<string, string> | undefined;

  constructor(
    status: number,
    code: ApiErrorCode,
    message: string,
    fields?: Record<string, string>,
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.fields = fields;
  }

  /** 403 and 404 are both shown as "not found" so we never confirm another tenant's IDs exist. */
  get isNotAccessible(): boolean {
    return this.status === 403 || this.status === 404;
  }
}

export function codeForStatus(status: number): ApiErrorCode {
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
    case "FORBIDDEN":
      return "You don't have permission to do that in this workspace.";
    case "NOT_FOUND":
      return "We couldn't find that in this workspace.";
    case "RATE_LIMITED":
      return "Too many requests. Wait a moment and try again.";
    case "NETWORK_ERROR":
      return "Can't reach the server. Check your connection and try again.";
    case "VALIDATION_FAILED":
    case "CONFLICT":
      return error.message;
    default:
      return "The server had a problem. Please try again.";
  }
}
