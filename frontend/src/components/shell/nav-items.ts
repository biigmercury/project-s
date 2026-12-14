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

/**
 * Phone bar priority: what people do every day on a phone comes first. The bar
 * takes the first ones this role can see; the rest go under "More" (in sidebar
 * order). If a role can't see a page here, the next one moves up.
 */
export const MOBILE_PRIORITY = ["/dashboard", "/follow-ups", "/insights", "/billing", "/contacts", "/broadcasts", "/replies", "/settings"];

/** Splits the visible nav into the phone bar's tabs and the "More" sheet. */
export function splitForMobile(items: NavItem[]): { bar: NavItem[]; more: NavItem[] } {
  if (items.length <= MOBILE_BAR_SLOTS) return { bar: items, more: [] };
  const rank = (i: NavItem) => {
    const r = MOBILE_PRIORITY.indexOf(i.href);
    return r === -1 ? MOBILE_PRIORITY.length : r;
  };
  const bar = [...items].sort((a, b) => rank(a) - rank(b)).slice(0, MOBILE_BAR_SLOTS - 1);
  // Bar order follows MOBILE_PRIORITY; the tab bar then moves Leads to the middle.
  return { bar, more: items.filter((i) => !bar.includes(i)) };
}

export function isActivePath(pathname: string, href: string): boolean {
  if (href === "/dashboard") return pathname === "/dashboard" || pathname.startsWith("/conversations");
  return pathname === href || pathname.startsWith(`${href}/`);
}
