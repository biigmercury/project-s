"use client";

import { useCallback } from "react";
import { usePathname, useRouter } from "next/navigation";
import { startTour } from "./product-tour";

/** "Take the tour": back to Leads (where it starts), then run it again. */
export function useReplayTour() {
  const router = useRouter();
  const pathname = usePathname();
  return useCallback(() => {
    if (pathname !== "/dashboard") router.push("/dashboard");
    startTour();
  }, [pathname, router]);
}
