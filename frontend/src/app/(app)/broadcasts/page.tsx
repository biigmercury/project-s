import type { Metadata } from "next";
import { BroadcastsView } from "./broadcasts-view";

export const metadata: Metadata = { title: "Broadcasts" };

// Data loads client-side behind the app shell's session gate.
export const instant = false;

export default function BroadcastsPage() {
  return <BroadcastsView />;
}
