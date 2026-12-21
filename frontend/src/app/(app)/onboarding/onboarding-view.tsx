"use client";

import Link from "next/link";
import { ArrowRight, BellRing, Check, MessageSquareText, RefreshCw, Smartphone, Upload, Users, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/cn";
import { useCurrentUser, useWorkspace } from "@/lib/session/session-context";
import { useWhatsApp } from "@/features/settings/use-settings";
import { useSync } from "@/features/sync/use-sync";
import { useReplies } from "@/features/replies/use-replies";
import { useMembers } from "@/features/leads/use-leads";

interface Step {
  icon: LucideIcon;
  title: string;
  body: string;
  href: string;
  cta: string;
  done: boolean | null;
  optional?: boolean;
}

/** After sign-up: what a new owner sets up, in order. Each step shows done once it's true. */
export function OnboardingView() {
  const user = useCurrentUser();
  const { businessName } = useWorkspace();
  const wa = useWhatsApp();
  const sync = useSync();
  const replies = useReplies();
  const members = useMembers();

  const steps: Step[] = [
    {
      icon: Smartphone,
      title: "Connect your WhatsApp number",
      body: "Scan a QR code with the phone, like WhatsApp Web.",
      href: "/settings#whatsapp",
      cta: "Connect",
      done: wa.data ? wa.data.status === "CONNECTED" : null,
    },
    {
      icon: RefreshCw,
      title: "Bring in your chats",
      body: "Sync the chats already on the number and sort them by hand or automatically.",
      href: "/settings#chat-sync",
      cta: "Sync chats",
      done: sync.data ? sync.data.status === "DONE" : null,
    },
    {
      icon: MessageSquareText,
      title: "Set up keywords and replies",
      body: "Write the answers auto-reply sends, the keywords that trigger each one, and your special-case keywords — all on one page.",
      href: "/replies",
      cta: "Set up",
      done: replies.data ? replies.data.length > 0 : null,
    },
    {
      icon: Users,
      title: "Invite your team",
      body: "Add managers and staff. Everyone gets a ping when a customer needs a person.",
      href: "/settings/team",
      cta: "Invite",
      done: members.data ? members.data.length > 1 : null,
    },
    {
      icon: Upload,
      title: "Import contacts",
      body: "Upload a CSV, Excel or vCard file of customers who've messaged you before.",
      href: "/contacts/import",
      cta: "Import",
      done: false,
      optional: true,
    },
    {
      icon: BellRing,
      title: "Turn on notifications",
      body: "Get pings on this phone or computer, even when the app is closed.",
      href: "/notifications",
      cta: "Turn on",
      done: false,
      optional: true,
    },
  ];
  const required = steps.filter((s) => !s.optional);
  const doneCount = required.filter((s) => s.done).length;

  return (
    <div className="reveal-children mx-auto max-w-2xl space-y-6">
      <div className="space-y-1">
        <h1 className="font-display text-2xl font-medium tracking-tight md:text-[1.75rem]">Welcome, {user.name.split(" ")[0]}</h1>
        <p className="text-sm text-ink-muted">
          Let&apos;s get {businessName} ready. {doneCount} of {required.length} done.
        </p>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-surface-3" aria-hidden>
        <div className="h-full rounded-full bg-lime transition-all" style={{ width: `${(doneCount / required.length) * 100}%` }} />
      </div>

      <ol className="space-y-3">
        {steps.map((step, i) => {
          const Icon = step.icon;
          return (
            <li key={step.title} className={cn("flex flex-wrap items-center gap-4 rounded-card border border-line bg-surface p-4 shadow-sm", step.done && "opacity-70")}>
              <span
                className={cn(
                  "flex size-10 shrink-0 items-center justify-center rounded-full",
                  step.done ? "bg-lime text-on-lime" : "bg-surface-3 text-ink-muted",
                )}
              >
                {step.done ? <Check className="size-5" aria-hidden /> : <Icon className="size-5" aria-hidden />}
              </span>
              <div className="min-w-[min(100%,14rem)] flex-1">
                <p className="text-sm font-medium">
                  <span className="sr-only">Step {i + 1}: </span>
                  {step.title}
                  {step.optional ? <span className="ml-2 text-xs font-normal text-ink-subtle">Optional</span> : null}
                  {step.done ? <span className="sr-only"> (done)</span> : null}
                </p>
                <p className="text-xs text-ink-muted">{step.body}</p>
              </div>
              {!step.done ? (
                <Link
                  href={step.href}
                  className="inline-flex h-9 items-center gap-1.5 rounded-full bg-surface-3 px-4 text-sm font-medium transition-colors hover:bg-line-strong"
                >
                  {step.cta}
                  <ArrowRight className="size-4" aria-hidden />
                </Link>
              ) : null}
            </li>
          );
        })}
      </ol>

      <Link href="/dashboard" className="inline-flex h-11 items-center gap-2 rounded-full bg-lime px-5 text-sm font-medium text-on-lime hover:bg-lime-strong">
        Go to your leads
        <ArrowRight className="size-4" aria-hidden />
      </Link>
    </div>
  );
}
