import { AlertCircle, Check, Clock } from "lucide-react";
import type { SendState } from "@/lib/api/types";
import { cn } from "@/lib/cn";

/**
 * Explicit send-state indicator. A FAILED message is always shown as
 * "Not sent", never as delivered (FR-09).
 */
export function DeliveryStateIndicator({
  state,
  className,
}: {
  state: SendState | "SENDING_LOCAL" | "FAILED_LOCAL";
  className?: string;
}) {
  switch (state) {
    case "PENDING":
    case "SENDING_LOCAL":
      return (
        <span className={cn("inline-flex items-center gap-1", className)}>
          <Clock className="size-3.5" aria-hidden />
          <span className="shimmer-text">Sending…</span>
        </span>
      );
    case "SENT":
      return (
        <span className={cn("inline-flex items-center gap-1", className)}>
          <Check className="size-3.5" aria-hidden />
          Sent
        </span>
      );
    case "FAILED":
    case "FAILED_LOCAL":
      return (
        <span className={cn("inline-flex items-center gap-1 font-medium text-danger-text", className)}>
          <AlertCircle className="size-3.5" aria-hidden />
          Not sent
        </span>
      );
    case "RECEIVED":
      return null;
  }
}
