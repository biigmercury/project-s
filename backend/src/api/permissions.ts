// Who can do what. The frontend hides things from the same list; every route enforces it.
import type { Role } from "../generated/prisma/enums.js";

export const PERMISSIONS = [
  "conversation:takeover",
  "conversation:reply",
  "conversation:view-locked",
  "lead:update",
  "followup:view",
  "followup:schedule",
  "lead:export",
  "lead:delete",
  "contacts:import",
  "contacts:lists",
  "broadcast:send",
  "replies:view",
  "replies:edit",
  "insights:view",
  "billing:view",
  "settings:view",
  "settings:edit",
  "connection:manage",
  "members:manage",
] as const;

export type Permission = (typeof PERMISSIONS)[number];

const STAFF: Permission[] = [
  "conversation:takeover",
  "conversation:reply",
  "lead:update",
  "followup:view",
  "followup:schedule",
  "lead:export",
  "replies:view",
];

const MANAGER: Permission[] = [
  ...STAFF,
  "conversation:view-locked",
  "contacts:import",
  "contacts:lists",
  "broadcast:send",
  "replies:edit",
  "insights:view",
  "billing:view",
  "settings:view",
];

/** Everything except what only the owner may hold. */
const OWNER: Permission[] = [...PERMISSIONS];

/** Never given to a custom role: only the owner manages the team. */
export const OWNER_ONLY: Permission[] = ["members:manage"];

export type BuiltInRole = Exclude<Role, "CUSTOM">;

export const BUILT_IN_PERMISSIONS: Record<BuiltInRole, Permission[]> = {
  OWNER,
  MANAGER,
  STAFF,
};

export const BUILT_IN_NAMES: Record<BuiltInRole, string> = { OWNER: "Owner", MANAGER: "Manager", STAFF: "Staff" };

export const isPermission = (p: string): p is Permission => (PERMISSIONS as readonly string[]).includes(p);

/** The permissions for a membership: built-in roles use fixed lists, custom roles their own. */
export function permissionsFor(role: Role, custom?: { permissions: string[] } | null): Permission[] {
  if (role === "CUSTOM") return (custom?.permissions ?? []).filter(isPermission).filter((p) => !OWNER_ONLY.includes(p));
  return BUILT_IN_PERMISSIONS[role];
}
