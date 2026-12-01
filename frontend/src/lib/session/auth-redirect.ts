export const SIGN_IN_PATH = "/sign-in";
export const DEFAULT_AFTER_SIGN_IN = "/dashboard";

/**
 * Only same-origin paths are allowed after sign-in, so a crafted
 * `?callbackUrl=https://evil.example` link can't bounce users off-site.
 */
export function safeCallbackPath(raw: string | null | undefined): string {
  if (!raw) return DEFAULT_AFTER_SIGN_IN;
  let path = raw;
  // Auth.js may hand back an absolute URL on our own origin.
  if (typeof window !== "undefined" && /^https?:\/\//i.test(raw)) {
    try {
      const url = new URL(raw);
      if (url.origin !== window.location.origin) return DEFAULT_AFTER_SIGN_IN;
      path = `${url.pathname}${url.search}${url.hash}`;
    } catch {
      return DEFAULT_AFTER_SIGN_IN;
    }
  }
  if (!path.startsWith("/") || path.startsWith("//") || path.startsWith("/\\")) {
    return DEFAULT_AFTER_SIGN_IN;
  }
  if (path === SIGN_IN_PATH || path.startsWith(`${SIGN_IN_PATH}?`) || path.startsWith(`${SIGN_IN_PATH}/`)) {
    return DEFAULT_AFTER_SIGN_IN;
  }
  return path;
}

/** /sign-in link that returns to `path` afterwards. */
export function signInHref(path?: string): string {
  const safe = safeCallbackPath(path);
  return safe === DEFAULT_AFTER_SIGN_IN
    ? SIGN_IN_PATH
    : `${SIGN_IN_PATH}?callbackUrl=${encodeURIComponent(safe)}`;
}
