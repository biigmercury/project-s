import type { Metadata } from "next";
import { BillingView } from "./billing-view";

export const metadata: Metadata = { title: "Billing" };

// Data loads client-side behind the app shell's session gate.
export const instant = false;

export default function BillingPage() {
  return <BillingView />;
}
