import { CalendarClock, ChartColumnBig, LayoutGrid, MessageSquareText, Settings, type LucideIcon } from "lucide-react";
import type { Permission } from "@/lib/session/permissions";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Hidden for roles without this permission. */
  permission?: Permission;
  /** Count bubble: conversations needing a person, or your overdue follow-ups. */
  badge?: "attention" | "followUps";
}

/** Only routes that exist are listed; items are added as each screen ships. */
export const NAV_ITEMS: NavItem[] = [
  { href: "/dashboard", label: "Leads", icon: LayoutGrid, badge: "attention" },
  { href: "/follow-ups", label: "Follow-ups", icon: CalendarClock, permission: "followup:view", badge: "followUps" },
  { href: "/replies", label: "Replies", icon: MessageSquareText, permission: "replies:view" },
  { href: "/insights", label: "Insights", icon: ChartColumnBig, permission: "insights:view" },
  { href: "/settings", label: "Settings", icon: Settings, permission: "settings:view" },
];

export function isActivePath(pathname: string, href: string): boolean {
  if (href === "/dashboard") return pathname === "/dashboard" || pathname.startsWith("/conversations");
  return pathname === href || pathname.startsWith(`${href}/`);
}
