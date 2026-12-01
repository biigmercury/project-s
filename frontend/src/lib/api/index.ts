import type { ApiClient } from "./contract";
import { httpClient } from "./http-client";
import { mockClient } from "./mock/mock-client";

/**
 * NEXT_PUBLIC_API_MODE selects the data source:
 *   "mock" (default) → in-memory mock that mirrors the contract
 *   "http"           → real backend API routes
 */
export const API_MODE: "mock" | "http" =
  process.env.NEXT_PUBLIC_API_MODE === "http" ? "http" : "mock";

export const api: ApiClient = API_MODE === "http" ? httpClient : mockClient;

export type { ApiClient } from "./contract";
