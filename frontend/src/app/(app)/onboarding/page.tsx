import type { Metadata } from "next";
import { OnboardingView } from "./onboarding-view";

export const metadata: Metadata = { title: "Set up your business" };

// Data loads client-side behind the app shell's session gate.
export const instant = false;

export default function OnboardingPage() {
  return <OnboardingView />;
}
