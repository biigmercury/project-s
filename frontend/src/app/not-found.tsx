import Link from "next/link";
import type { Metadata } from "next";
import { ArrowLeft } from "lucide-react";
import { BrandMark } from "@/components/shell/brand-mark";

export const metadata: Metadata = { title: "Page not found" };

/** Unmatched URLs anywhere in the app (renders inside the root layout, outside the app shell). */
export default function NotFound() {
  return (
    <main className="flex min-h-dvh items-center justify-center px-4 py-10">
      <div className="w-full max-w-sm space-y-5 text-center">
        <BrandMark className="mx-auto size-10" />
        <div className="space-y-1.5">
          <p className="font-display text-4xl font-light text-ink-subtle">404</p>
          <h1 className="font-display text-xl font-medium">Page not found</h1>
          <p className="text-sm text-ink-muted">
            The link may be wrong or out of date. Check the address, or go back to your leads.
          </p>
        </div>
        <Link
          href="/dashboard"
          className="inline-flex h-11 items-center justify-center gap-2 rounded-full bg-lime px-5 text-sm font-medium text-on-lime transition-colors hover:bg-lime-strong"
        >
          <ArrowLeft className="size-4" aria-hidden />
          Back to leads
        </Link>
      </div>
    </main>
  );
}
