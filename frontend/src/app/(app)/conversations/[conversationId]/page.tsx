import { Suspense } from "react";
import type { Metadata } from "next";
import { ConversationView } from "./conversation-view";

export const metadata: Metadata = { title: "Conversation" };

// Data is fetched client-side behind the session gate in the app shell, so this
// segment can't be part of the prerendered shell; opt out of instant validation.
export const instant = false;

export default function ConversationPage() {
  return (
    <Suspense fallback={null}>
      <ConversationView />
    </Suspense>
  );
}
