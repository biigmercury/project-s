import type { RequestSignInLinkInput } from "./contract";
import { ApiError, codeForStatus } from "./errors";

/**
 * Talks to the backend's Auth.js routes (ASSUMPTION A1–A4 in docs/api-contract.md).
 * Auth.js runs in the backend; this file only posts its forms, so no secrets
 * or provider config live in the frontend.
 */

const AUTH_BASE_URL = process.env.NEXT_PUBLIC_AUTH_BASE_URL ?? "/api/auth";
/** Auth.js v5 email provider id: "nodemailer", "resend", "sendgrid", "postmark"… */
const EMAIL_PROVIDER_ID = process.env.NEXT_PUBLIC_AUTH_EMAIL_PROVIDER ?? "nodemailer";

async function getCsrfToken(): Promise<string> {
  const body = await authFetch<{ csrfToken?: string }>("/csrf");
  if (!body.csrfToken) throw new ApiError(500, "SERVER_ERROR", "Missing CSRF token");
  return body.csrfToken;
}

async function authFetch<T>(path: string, form?: Record<string, string>): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${AUTH_BASE_URL}${path}`, {
      method: form ? "POST" : "GET",
      credentials: "same-origin",
      headers: {
        Accept: "application/json",
        // Auth.js v5: answer with { url } instead of a 302, so we stay on our page.
        "X-Auth-Return-Redirect": "1",
        ...(form ? { "Content-Type": "application/x-www-form-urlencoded" } : {}),
      },
      body: form ? new URLSearchParams(form) : undefined,
    });
  } catch {
    throw new ApiError(0, "NETWORK_ERROR", "Network request failed");
  }
  if (!response.ok) {
    throw new ApiError(response.status, codeForStatus(response.status), response.statusText);
  }
  return (await response.json()) as T;
}

/** Auth.js reports failures as a redirect URL carrying `?error=`. */
function throwIfAuthError(url: string | undefined) {
  if (!url) return;
  const error = new URL(url, window.location.origin).searchParams.get("error");
  if (error) throw new ApiError(400, "VALIDATION_FAILED", authErrorMessage(error));
}

export async function requestSignInLink({ email, callbackPath }: RequestSignInLinkInput) {
  const csrfToken = await getCsrfToken();
  const body = await authFetch<{ url?: string }>(`/signin/${EMAIL_PROVIDER_ID}`, {
    email,
    csrfToken,
    callbackUrl: new URL(callbackPath, window.location.origin).toString(),
  });
  throwIfAuthError(body.url);
}

export async function signOut() {
  const csrfToken = await getCsrfToken();
  await authFetch<{ url?: string }>("/signout", { csrfToken });
}

/**
 * Copy for Auth.js error codes, used both for `?error=` on /sign-in (when the
 * backend redirects there) and for errors returned while requesting a link.
 */
export function authErrorMessage(code: string): string {
  switch (code) {
    case "Verification":
      return "That sign-in link has expired or was already used. Request a new one below.";
    case "AccessDenied":
      return "This email isn't linked to a workspace yet. Ask a business owner to invite you.";
    case "EmailSignin":
    case "EmailSignInError":
      return "We couldn't send the email. Check the address and try again.";
    case "Configuration":
    default:
      return "Sign-in isn't available right now. Try again in a few minutes.";
  }
}
