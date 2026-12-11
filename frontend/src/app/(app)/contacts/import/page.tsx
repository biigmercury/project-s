import type { Metadata } from "next";
import { ImportView } from "./import-view";

export const metadata: Metadata = { title: "Import contacts" };

// Data loads client-side behind the app shell's session gate.
export const instant = false;

export default function ImportPage() {
  return <ImportView />;
}
