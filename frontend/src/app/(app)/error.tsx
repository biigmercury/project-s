"use client"; // Error boundaries must be Client Components

import { useEffect } from "react";
import { ErrorState } from "@/components/ui/states";

/**
 * Unexpected render errors in any app screen. Sits inside the app shell, so
 * the nav stays usable; data-loading errors are handled by each screen itself.
 */
export default function AppError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    // Swap for the error reporting service once one is chosen.
    console.error(error);
  }, [error]);

  return (
    <div className="mx-auto max-w-lg pt-10">
      <ErrorState
        title="This screen hit a problem"
        error={error}
        onRetry={retry}
      />
    </div>
  );
}
