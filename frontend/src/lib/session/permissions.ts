import type { Role } from "@/lib/api/types";

/**
 * FR-01 role matrix. The UI hides or disables actions based on this map, but
 * the backend remains the authority and must enforce the same rules.
 */
export type Permission =
  | "conversation:takeover"
  | "conversation:reply"
  | "lead:update"
  | "lead:export"
  | "followup:view"
  | "business-context:view"
  | "insights:view"
  | "business-context:edit"
  | "connection:manage"
  | "lead:delete"
  | "members:manage"
  | "workspace:settings";

const STAFF_PERMISSIONS: ReadonlySet<Permission> = new Set<Permission>([
  "conversation:takeover",
  "conversation:reply",
  "lead:update",
  "lead:export",
  "followup:view",
  // Staff can read what the AI knows (to answer consistently), not change it.
  "business-context:view",
]);

const OWNER_PERMISSIONS: ReadonlySet<Permission> = new Set<Permission>([
  ...STAFF_PERMISSIONS,
  // ASSUMPTION: business numbers (conversion, workload) are for owners.
  "insights:view",
  "business-context:edit",
  "connection:manage",
  "lead:delete",
  "members:manage",
  "workspace:settings",
]);

export function roleCan(role: Role, permission: Permission): boolean {
  return (role === "OWNER" ? OWNER_PERMISSIONS : STAFF_PERMISSIONS).has(permission);
}

export const ROLE_LABEL: Record<Role, string> = {
  OWNER: "Owner",
  STAFF: "Staff",
};
