import type { Metadata } from "next";
import { AiSettingsView } from "./ai-settings-view";

export const metadata: Metadata = { title: "AI settings" };

// Data loads client-side behind the app shell's session gate.
export const instant = false;

export default function AiSettingsPage() {
  return <AiSettingsView />;
}
