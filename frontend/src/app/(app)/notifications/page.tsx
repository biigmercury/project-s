import type { Metadata } from "next";
import { NotificationsView } from "./notifications-view";

export const metadata: Metadata = { title: "Notifications" };

// Data loads client-side behind the app shell's session gate.
export const instant = false;

export default function NotificationsPage() {
  return <NotificationsView />;
}
