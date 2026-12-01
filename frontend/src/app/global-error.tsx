"use client"; // Error boundaries must be Client Components

import "@fontsource/poppins/400.css";
import "@fontsource/poppins/500.css";
import "./globals.css";

/**
 * Last-resort screen when the root layout itself fails. Renders its own
 * document, so it imports the global styles and fonts again.
 */
export default function GlobalError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="en" data-theme="light" className="h-full antialiased">
      <body className="min-h-full">
        <title>Something went wrong · Workspace</title>
        <main className="flex min-h-dvh items-center justify-center px-4">
          <div role="alert" className="w-full max-w-sm space-y-4 text-center">
            <h1 className="font-display text-xl font-medium">Something went wrong</h1>
            <p className="text-sm text-ink-muted">
              The app couldn&apos;t load. Try again, or reload the page in a minute.
            </p>
            <button
              type="button"
              onClick={() => retry()}
              className="inline-flex h-11 items-center justify-center rounded-full bg-lime px-5 text-sm font-medium text-on-lime hover:bg-lime-strong"
            >
              Try again
            </button>
          </div>
        </main>
      </body>
    </html>
  );
}
