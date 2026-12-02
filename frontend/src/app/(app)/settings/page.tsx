import type { Metadata } from "next";
import { SettingsView } from "./settings-view";

export const metadata: Metadata = { title: "Settings" };

// Data loads client-side behind the app shell's session gate.
export const instant = false;

export default function SettingsPage() {
  return <SettingsView />;
}
