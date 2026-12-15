import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

/** A titled card that groups related settings or content. */
export function SectionCard({
  title,
  description,
  action,
  children,
  className,
  id,
}: {
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  id?: string;
}) {
  return (
    <section id={id} className={cn("reveal-children space-y-4 rounded-card border border-line bg-surface p-5 shadow-sm", className)}>
      <header className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
        <div className="min-w-[min(100%,14rem)] flex-1">
          <h2 className="text-[15px] font-medium">{title}</h2>
          {description ? <p className="text-xs text-ink-muted">{description}</p> : null}
        </div>
        {action}
      </header>
      {children}
    </section>
  );
}
