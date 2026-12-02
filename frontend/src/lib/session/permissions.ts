import type { Role } from "@/lib/api/types";

/**
 * FR-01 role matrix, matching the backend's checks (requireMember("OWNER") on
 * reply/settings writes, lead deletion, WhatsApp actions and member changes).
 * The UI hides or disables actions from this map; the backend stays the authority.
 */
export type Permission =
  | "conversation:takeover"
  | "conversation:reply"
  | "lead:update"
  | "lead:export"
  | "followup:view"
  | "replies:view"
  | "insights:view"
  | "settings:view"
  | "replies:edit"
  | "settings:edit"
  | "connection:manage"
  | "lead:delete"
  | "members:manage";

const STAFF_PERMISSIONS: ReadonlySet<Permission> = new Set<Permission>([
  "conversation:takeover",
  "conversation:reply",
  "lead:update",
  "lead:export",
  "followup:view",
  // Staff can read the approved replies and settings (to answer consistently), not change them.
  "replies:view",
  "insights:view",
  "settings:view",
]);

const OWNER_PERMISSIONS: ReadonlySet<Permission> = new Set<Permission>([
  ...STAFF_PERMISSIONS,
  "replies:edit",
  "settings:edit",
  "connection:manage",
  "lead:delete",
  "members:manage",
]);

export function roleCan(role: Role, permission: Permission): boolean {
  return (role === "OWNER" ? OWNER_PERMISSIONS : STAFF_PERMISSIONS).has(permission);
}

export const ROLE_LABEL: Record<Role, string> = {
  OWNER: "Owner",
  STAFF: "Staff",
};
