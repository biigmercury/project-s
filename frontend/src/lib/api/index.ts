import type { ApiClient } from "./contract";
import { httpClient } from "./http-client";
import { mockClient } from "./mock/mock-client";

/**
 * NEXT_PUBLIC_API_MODE selects the data source:
 *   "http" (default) → the real backend API
 *   "mock"           → in-memory mock that mirrors the contract (local design work only)
 */
export const API_MODE: "mock" | "http" =
  process.env.NEXT_PUBLIC_API_MODE === "mock" ? "mock" : "http";

export const api: ApiClient = API_MODE === "http" ? httpClient : mockClient;

export type { ApiClient } from "./contract";
