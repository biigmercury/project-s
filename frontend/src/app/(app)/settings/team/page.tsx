import type { Metadata } from "next";
import { TeamView } from "./team-view";

export const metadata: Metadata = { title: "Team" };

// Data loads client-side behind the app shell's session gate.
export const instant = false;

export default function TeamPage() {
  return <TeamView />;
}
