import type { BusinessMembership, Role } from "@/lib/api/types";

/**
 * Role matrix (PRD v4, PM decisions 2026-12-10). Everyone sees all leads;
 * roles decide what each person can do. The backend stays the authority: when
 * it sends `permissions` with a membership, that list wins over these defaults.
 */
export type Permission =
  | "conversation:takeover"
  | "conversation:reply"
  | "conversation:view-locked"
  | "lead:update"
  | "followup:view"
  | "followup:schedule"
  | "lead:export"
  | "lead:delete"
  | "contacts:import"
  | "contacts:lists"
  | "broadcast:send"
  | "replies:view"
  | "replies:edit"
  | "insights:view"
  | "billing:view"
  | "settings:view"
  | "settings:edit"
  | "connection:manage"
  | "members:manage";

export interface PermissionGroup {
  group: string;
  items: { key: Permission; label: string }[];
}

/** Every action in the app, as the custom role editor lists them. */
export const PERMISSION_GROUPS: PermissionGroup[] = [
  {
    group: "Conversations",
    items: [
      { key: "conversation:takeover", label: "Take over a chat and hand it back" },
      { key: "conversation:reply", label: "Reply to customers" },
      { key: "conversation:view-locked", label: "See chats a teammate is handling (read only)" },
    ],
  },
  {
    group: "Leads",
    items: [
      { key: "lead:update", label: "Update lead status, notes and follow-up date" },
      { key: "followup:view", label: "See follow-ups" },
      { key: "followup:schedule", label: "Schedule follow-up messages" },
      { key: "lead:export", label: "Export leads to CSV" },
      { key: "lead:delete", label: "Delete leads and their messages" },
    ],
  },
  {
    group: "Contacts and broadcasts",
    items: [
      { key: "contacts:import", label: "Import contacts" },
      { key: "contacts:lists", label: "Create and manage contact lists" },
      { key: "broadcast:send", label: "Send broadcasts" },
    ],
  },
  {
    group: "Replies",
    items: [
      { key: "replies:view", label: "See the reply library" },
      { key: "replies:edit", label: "Edit replies and the welcome menu" },
    ],
  },
  {
    group: "Reports and billing",
    items: [
      { key: "insights:view", label: "See reports (Insights)" },
      { key: "billing:view", label: "See billing and costs" },
    ],
  },
  {
    group: "Settings",
    items: [
      { key: "settings:view", label: "See settings" },
      { key: "settings:edit", label: "Change auto-reply settings" },
      { key: "connection:manage", label: "Connect WhatsApp, sync chats and add numbers" },
    ],
  },
];

/** Only the owner manages the team; no custom role can be given it. */
export const OWNER_ONLY: ReadonlySet<Permission> = new Set<Permission>(["members:manage"]);

export const ALL_PERMISSIONS: Permission[] = [
  ...PERMISSION_GROUPS.flatMap((g) => g.items.map((i) => i.key)),
  ...OWNER_ONLY,
];

const STAFF_DEFAULTS: Permission[] = [
  "conversation:takeover",
  "conversation:reply",
  "lead:update",
  "followup:view",
  "followup:schedule",
  "lead:export",
  "replies:view",
];

const MANAGER_DEFAULTS: Permission[] = [
  ...STAFF_DEFAULTS,
  "conversation:view-locked",
  "contacts:import",
  "contacts:lists",
  "broadcast:send",
  "replies:edit",
  "insights:view",
  "billing:view",
  "settings:view",
];

export const DEFAULT_PERMISSIONS: Record<Exclude<Role, "CUSTOM">, ReadonlySet<Permission>> = {
  OWNER: new Set(ALL_PERMISSIONS),
  MANAGER: new Set(MANAGER_DEFAULTS),
  STAFF: new Set(STAFF_DEFAULTS),
};

const KNOWN = new Set<string>(ALL_PERMISSIONS);

/** What this membership allows: the owner always has everything. */
export function permissionsOf(membership: Pick<BusinessMembership, "role" | "permissions">): ReadonlySet<Permission> {
  if (membership.role === "OWNER") return DEFAULT_PERMISSIONS.OWNER;
  if (membership.permissions) {
    return new Set(membership.permissions.filter((p): p is Permission => KNOWN.has(p) && !OWNER_ONLY.has(p as Permission)));
  }
  return membership.role === "CUSTOM" ? DEFAULT_PERMISSIONS.STAFF : DEFAULT_PERMISSIONS[membership.role];
}

export function roleCan(role: Exclude<Role, "CUSTOM">, permission: Permission): boolean {
  return DEFAULT_PERMISSIONS[role].has(permission);
}

export const ROLE_LABEL: Record<Role, string> = {
  OWNER: "Owner",
  MANAGER: "Manager",
  STAFF: "Staff",
  CUSTOM: "Custom",
};

export function roleNameOf(membership: Pick<BusinessMembership, "role" | "roleName">): string {
  return membership.roleName ?? ROLE_LABEL[membership.role];
}

/** Pages a role may not open; the shell shows "no access" instead. */
export const ROUTE_PERMISSIONS: { prefix: string; permission: Permission }[] = [
  { prefix: "/follow-ups", permission: "followup:view" },
  { prefix: "/replies", permission: "replies:view" },
  { prefix: "/insights", permission: "insights:view" },
  { prefix: "/settings/team", permission: "members:manage" },
  { prefix: "/settings", permission: "settings:view" },
  { prefix: "/contacts/import", permission: "contacts:import" },
  { prefix: "/contacts", permission: "contacts:lists" },
  { prefix: "/broadcasts", permission: "broadcast:send" },
  { prefix: "/billing", permission: "billing:view" },
  { prefix: "/onboarding", permission: "members:manage" },
];

export function routePermission(pathname: string): Permission | null {
  const match = ROUTE_PERMISSIONS.find((r) => pathname === r.prefix || pathname.startsWith(`${r.prefix}/`));
  return match?.permission ?? null;
}
