import { Bell, CalendarClock, ChartColumnBig, Contact, LayoutGrid, Megaphone, MessageSquareText, Settings, Wallet, type LucideIcon } from "lucide-react";
import type { Permission } from "@/lib/session/permissions";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Hidden for roles without this permission. */
  permission?: Permission;
  /** Count bubble: conversations needing a person, your overdue follow-ups, or unread notifications. */
  badge?: "attention" | "followUps" | "notifications";
  /** Sidebar group: day-to-day work, or running the workspace. */
  section?: "main" | "workspace";
}

/** The phone bar fits this many; the rest go under "More". */
export const MOBILE_BAR_SLOTS = 5;

/** Only routes that exist are listed; items are added as each screen ships. */
export const NAV_ITEMS: NavItem[] = [
  { href: "/dashboard", label: "Leads", icon: LayoutGrid, badge: "attention", section: "main" },
  { href: "/follow-ups", label: "Follow-ups", icon: CalendarClock, permission: "followup:view", badge: "followUps", section: "main" },
  { href: "/contacts", label: "Contacts", icon: Contact, permission: "contacts:lists", section: "main" },
  { href: "/broadcasts", label: "Broadcasts", icon: Megaphone, permission: "broadcast:send", section: "main" },
  { href: "/replies", label: "Replies", icon: MessageSquareText, permission: "replies:view", section: "workspace" },
  { href: "/insights", label: "Insights", icon: ChartColumnBig, permission: "insights:view", section: "workspace" },
  { href: "/billing", label: "Billing", icon: Wallet, permission: "billing:view", section: "workspace" },
  { href: "/settings", label: "Settings", icon: Settings, permission: "settings:view", section: "workspace" },
];

/** Everyone gets notifications: in the desktop sidebar and the phone "More" sheet. */
export const NOTIFICATIONS_ITEM: NavItem = { href: "/notifications", label: "Notifications", icon: Bell, badge: "notifications", section: "workspace" };

export function isActivePath(pathname: string, href: string): boolean {
  if (href === "/dashboard") return pathname === "/dashboard" || pathname.startsWith("/conversations");
  return pathname === href || pathname.startsWith(`${href}/`);
}
