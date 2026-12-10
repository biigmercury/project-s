import type { Metadata } from "next";
import { ContactsView } from "./contacts-view";

export const metadata: Metadata = { title: "Contacts" };

// Data loads client-side behind the app shell's session gate.
export const instant = false;

export default function ContactsPage() {
  return <ContactsView />;
}
