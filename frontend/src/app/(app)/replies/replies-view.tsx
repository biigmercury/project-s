"use client";

import { useEffect, useId, useState, type FormEvent, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { ArrowDown, ArrowUp, BellOff, Check, Eye, FlaskConical, Hand, ListOrdered, Pencil, Plus, Trash2 } from "lucide-react";
import { describeError } from "@/lib/api/errors";
import type { BusinessSettings, Reply, ReplyTestResult } from "@/lib/api/types";
import { MAX_SETTINGS_MESSAGE_LENGTH } from "@/lib/domain/limits";
import { buildMenuText } from "@/lib/domain/matcher";
import { formatRelativeShort } from "@/lib/format";
import { cn } from "@/lib/cn";
import { useWorkspace } from "@/lib/session/session-context";
import { useDeleteReply, useReorderReplies, useReplies, useTestReply, useToggleReply } from "@/features/replies/use-replies";
import { useSettings, useUpdateSettings } from "@/features/settings/use-settings";
import { Button } from "@/components/ui/button";
import { ChipsInput } from "@/components/ui/chips-input";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Field, fieldDescribedBy, inputClass } from "@/components/ui/field";
import { SectionCard } from "@/components/ui/section-card";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/ui/states";
import { Switch } from "@/components/ui/switch";
import { WhatsAppText } from "@/components/conversation/whatsapp-text";
import { ReplyEditor } from "@/components/replies/reply-editor";
import { SuccessCheck } from "@/components/ui/motion";

/** Reply library (FR-03), welcome/hand-off messages, and the reply tester (FR-18). */
export function RepliesView() {
  const { can } = useWorkspace();
  const canEdit = can("replies:edit");
  // Keywords are saved through /settings, which the backend gates on settings:edit.
  const canEditKeywords = can("settings:edit");
  const searchParams = useSearchParams();
  const replies = useReplies();
  const settings = useSettings();
  const [editing, setEditing] = useState<Reply | "new" | null>(null);
  // Kept here: the messages form remounts when the saved settings come back (new updatedAt).
  const [savedVersion, setSavedVersion] = useState<string | null>(null);
  const [savedKeywordsVersion, setSavedKeywordsVersion] = useState<string | null>(null);

  return (
    <div className="reveal-children mx-auto max-w-5xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-1">
          <h1 className="font-display text-2xl font-medium tracking-tight md:text-[1.75rem]">Replies</h1>
        </div>
        {canEdit ? (
          <Button variant="primary" onClick={() => setEditing("new")} icon={<Plus className="size-4" aria-hidden />}>
            New reply
          </Button>
        ) : null}
      </div>

      {!canEdit ? (
        <p role="status" className="flex items-center gap-2 rounded-2xl bg-surface-3 px-4 py-3 text-sm text-ink-muted">
          <Eye className="size-4 shrink-0" aria-hidden />
          You can view and test replies. Only owners can change them.
        </p>
      ) : null}

      <ReplyTester key={searchParams.get("test") ?? ""} initialText={searchParams.get("test") ?? ""} />

      {replies.isPending ? (
        <RepliesSkeleton />
      ) : replies.isError ? (
        <ErrorState title="Couldn't load your replies" error={replies.error} onRetry={() => void replies.refetch()} retrying={replies.isRefetching} />
      ) : (
        <ReplyLibrary replies={replies.data} canEdit={canEdit} onEdit={setEditing} />
      )}

      {settings.data ? (
        <SpecialKeywords
          key={`kw-${settings.data.updatedAt}`}
          settings={settings.data}
          canEdit={canEditKeywords}
          justSaved={savedKeywordsVersion === settings.data.updatedAt}
          onSaved={setSavedKeywordsVersion}
        />
      ) : null}

      {settings.data && replies.data ? (
        <MenuMessages
          key={settings.data.updatedAt}
          settings={settings.data}
          replies={replies.data}
          canEdit={canEdit}
          justSaved={savedVersion === settings.data.updatedAt}
          onSaved={setSavedVersion}
        />
      ) : null}

      {editing ? <ReplyEditor reply={editing === "new" ? null : editing} onClose={() => setEditing(null)} /> : null}
    </div>
  );
}

// ---------------------------------------------------------------------------

function ReplyTester({ initialText }: { initialText: string }) {
  const id = useId();
  const [text, setText] = useState(initialText);
  const test = useTestReply();
  const { mutate } = test;

  // Opened from an unmatched message ("Test & add keyword"): run it straight away.
  useEffect(() => {
    if (initialText) mutate(initialText);
  }, [initialText, mutate]);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (text.trim()) test.mutate(text.trim());
  }

  return (
    <SectionCard
      title="Test a message"
    >
      <form onSubmit={submit} className="flex flex-col gap-2 sm:flex-row">
        <label htmlFor={id} className="sr-only">
          Customer message
        </label>
        <input
          id={id}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="e.g. How much is the cyber security course?"
          maxLength={2000}
          className={cn(inputClass, "flex-1")}
        />
        <Button type="submit" variant="primary" loading={test.isPending} disabled={!text.trim()} icon={<FlaskConical className="size-4" aria-hidden />}>
          Test
        </Button>
      </form>
      {test.isError ? (
        <p role="alert" className="text-sm text-danger-text">
          {describeError(test.error)}
        </p>
      ) : test.data ? (
        <TestResult result={test.data} />
      ) : null}
    </SectionCard>
  );
}

const NONE_REASON: Record<string, string> = {
  cooldown: "Nothing is sent: this reply already went to the customer recently (cooldown).",
  greeting_after_menu: "Nothing is sent: just a greeting, and the menu was already sent.",
  empty: "Nothing is sent: the message has no words to match.",
};

function TestResult({ result }: { result: ReplyTestResult }) {
  const summary =
    result.outcome === "replies"
      ? `Sends ${result.messages.length === 1 ? "this reply" : `${result.messages.length} replies`}`
      : result.outcome === "menu"
        ? "No keyword matched, so the welcome menu is sent"
        : result.outcome === "handoff"
          ? `Hands the chat to a person${result.reason ? `: ${result.reason}` : ""}`
          : result.outcome === "opt_out"
            ? "Marks the customer as opted out. No more automated replies"
            : (NONE_REASON[result.reason ?? ""] ?? "Nothing is sent.");
  const Icon = result.outcome === "handoff" ? Hand : result.outcome === "opt_out" ? BellOff : result.outcome === "menu" ? ListOrdered : Check;

  return (
    <div role="status" className="space-y-3 rounded-2xl bg-surface-2 p-4">
      <p className={cn("flex items-center gap-2 text-sm font-medium", result.outcome === "handoff" && "text-danger-text")}>
        <Icon className="size-4 shrink-0" aria-hidden />
        {summary}
      </p>
      {result.messages.map((m, i) => (
        <div key={i} className="space-y-1">
          {m.title ? (
            <p className="text-xs text-ink-muted">
              {m.title}
              {m.matchedKeyword ? (
                <>
                  {" "}
                  · matched <code className="rounded bg-surface-3 px-1 py-0.5 text-[11px]">{m.matchedKeyword}</code>
                </>
              ) : null}
            </p>
          ) : null}
          <div className="max-w-xl rounded-2xl rounded-br-md bg-lime-soft px-3.5 py-2 text-[13.5px] leading-relaxed break-words whitespace-pre-wrap ring-1 ring-inset ring-lime-strong/30">
            <WhatsAppText text={m.text} />
          </div>
        </div>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------

function ReplyLibrary({
  replies,
  canEdit,
  onEdit,
}: {
  replies: Reply[];
  canEdit: boolean;
  onEdit: (reply: Reply) => void;
}) {
  const toggle = useToggleReply();
  const reorder = useReorderReplies();
  const remove = useDeleteReply();
  const [confirmDelete, setConfirmDelete] = useState<Reply | null>(null);
  const error = toggle.error ?? reorder.error ?? remove.error;

  function move(index: number, by: -1 | 1) {
    const order = replies.map((r) => r.id);
    const [item] = order.splice(index, 1);
    order.splice(index + by, 0, item!);
    reorder.mutate(order);
  }

  if (replies.length === 0) {
    return (
      <EmptyState
        icon={ListOrdered}
        title="No replies yet"
        description="Add a reply for each thing customers ask about, with the keywords that should trigger it."
      />
    );
  }

  // Menu numbers count active replies only, in menu order.
  const menuNumbers = new Map(replies.filter((r) => r.active).map((r, i) => [r.id, i + 1]));
  return (
    <section aria-labelledby="library-heading" className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
        <h2 id="library-heading" className="text-[15px] font-medium">
          Reply library <span className="text-sm font-normal text-ink-muted">· {replies.length}</span>
        </h2>
        <p className="text-xs text-ink-muted">Order = order in the welcome menu</p>
      </div>
      {error ? (
        <p role="alert" className="rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger-text">
          {describeError(error)}
        </p>
      ) : null}
      <ol className="space-y-3">
        {replies.map((reply, index) => {
          const menuNumber = menuNumbers.get(reply.id);
          return (
            <li key={reply.id} className={cn("rounded-card border border-line bg-surface p-4 shadow-sm", !reply.active && "opacity-70")}>
              <div className="flex flex-wrap items-start gap-3">
                <span
                  aria-label={reply.active ? `Menu option ${menuNumber}` : "Not in the menu"}
                  className={cn(
                    "flex size-8 shrink-0 items-center justify-center rounded-full text-sm font-medium",
                    reply.active ? "bg-lime text-on-lime" : "bg-surface-3 text-ink-subtle",
                  )}
                >
                  {reply.active ? menuNumber : "–"}
                </span>
                <div className="min-w-[min(100%,11rem)] flex-1">
                  <h3 className="text-[15px] font-medium">{reply.title}</h3>
                  <p className="text-xs text-ink-muted">
                    Menu: {reply.menuLabel}
                    {reply.priority ? ` · Priority ${reply.priority}` : ""} · Updated {formatRelativeShort(reply.updatedAt)}
                  </p>
                </div>
                <div className="ml-auto flex items-center gap-1">
                  {canEdit ? (
                    <>
                      <IconButton label={`Move ${reply.title} up`} disabled={index === 0 || reorder.isPending} onClick={() => move(index, -1)}>
                        <ArrowUp className="size-4" aria-hidden />
                      </IconButton>
                      <IconButton
                        label={`Move ${reply.title} down`}
                        disabled={index === replies.length - 1 || reorder.isPending}
                        onClick={() => move(index, 1)}
                      >
                        <ArrowDown className="size-4" aria-hidden />
                      </IconButton>
                      <IconButton label={`Edit ${reply.title}`} onClick={() => onEdit(reply)}>
                        <Pencil className="size-4" aria-hidden />
                      </IconButton>
                      <IconButton label={`Delete ${reply.title}`} danger onClick={() => setConfirmDelete(reply)}>
                        <Trash2 className="size-4" aria-hidden />
                      </IconButton>
                    </>
                  ) : null}
                </div>
              </div>

              <ul aria-label="Keywords" className="mt-3 flex flex-wrap gap-1.5">
                {reply.keywords.map((k) => (
                  <li key={k} className="rounded-full bg-surface-3 px-2.5 py-1 text-xs">
                    {k}
                  </li>
                ))}
              </ul>

              <details className="group mt-3">
                <summary className="cursor-pointer text-xs font-medium text-ink-muted select-none hover:text-ink">Show message</summary>
                <div className="mt-2 max-w-xl rounded-2xl rounded-br-md bg-lime-soft px-3.5 py-2 text-[13.5px] leading-relaxed break-words whitespace-pre-wrap ring-1 ring-inset ring-lime-strong/30">
                  <WhatsAppText text={reply.body} />
                </div>
              </details>

              {canEdit ? (
                <Switch
                  className="mt-3 max-w-xs"
                  checked={reply.active}
                  disabled={toggle.isPending && toggle.variables?.id === reply.id}
                  onChange={(active) => toggle.mutate({ id: reply.id, active })}
                  label={reply.active ? "Active" : "Turned off"}
                />
              ) : null}
            </li>
          );
        })}
      </ol>

      <ConfirmDialog
        open={confirmDelete !== null}
        tone="danger"
        title={`Delete “${confirmDelete?.title ?? ""}”?`}
        description="It's removed from the welcome menu and its keywords stop working. Messages already sent stay in the conversations. To pause it instead, turn it off."
        confirmLabel="Delete reply"
        loading={remove.isPending}
        onCancel={() => setConfirmDelete(null)}
        onConfirm={() => {
          if (confirmDelete) remove.mutate(confirmDelete.id, { onSettled: () => setConfirmDelete(null) });
        }}
      />
    </section>
  );
}

function IconButton({
  label,
  onClick,
  disabled,
  danger,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  danger?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "rounded-full p-2 text-ink-muted transition-colors disabled:opacity-35",
        danger ? "hover:bg-danger-soft hover:text-danger-text" : "hover:bg-surface-3 hover:text-ink",
      )}
    >
      {children}
    </button>
  );
}

// ---------------------------------------------------------------------------

/** The welcome menu intro and hand-off message (FR-03), stored in /settings. */
function MenuMessages({
  settings,
  replies,
  canEdit,
  justSaved,
  onSaved,
}: {
  settings: BusinessSettings;
  replies: Reply[];
  canEdit: boolean;
  justSaved: boolean;
  onSaved: (version: string) => void;
}) {
  const ids = { intro: useId(), handoff: useId() };
  const update = useUpdateSettings();
  const [intro, setIntro] = useState(settings.welcomeMenuIntro);
  const [handoff, setHandoff] = useState(settings.handoffMessage);
  const dirty = intro !== settings.welcomeMenuIntro || handoff !== settings.handoffMessage;
  const errors = {
    intro: !intro.trim() ? "Write the line above the menu." : intro.length > MAX_SETTINGS_MESSAGE_LENGTH ? "Too long." : undefined,
    handoff: !handoff.trim() ? "Write the hand-off message." : handoff.length > MAX_SETTINGS_MESSAGE_LENGTH ? "Too long." : undefined,
  };
  const menuPreview = buildMenuText(
    intro || settings.welcomeMenuIntro,
    replies.filter((r) => r.active).map((r) => ({ id: r.id, title: r.title, menuLabel: r.menuLabel, menuOrder: r.menuOrder, priority: r.priority, keywords: r.keywords })),
  );

  function submit(event: FormEvent) {
    event.preventDefault();
    if (errors.intro || errors.handoff) return;
    const input: { welcomeMenuIntro?: string; handoffMessage?: string } = {};
    if (intro !== settings.welcomeMenuIntro) input.welcomeMenuIntro = intro.trim();
    if (handoff !== settings.handoffMessage) input.handoffMessage = handoff.trim();
    update.mutate(input, { onSuccess: (saved) => onSaved(saved.updatedAt) });
  }

  return (
    <SectionCard
      title="Welcome menu and hand-off message"
      description="The menu goes out when nothing matches or the customer just says hello. The hand-off message goes out when a person needs to take over."
    >
      <form onSubmit={submit} className="grid gap-5 md:grid-cols-2">
        <fieldset disabled={!canEdit || update.isPending} className="space-y-4">
          <legend className="sr-only">Messages</legend>
          <Field id={ids.intro} label="Line above the menu" error={dirty ? errors.intro : undefined}>
            <textarea
              id={ids.intro}
              rows={3}
              value={intro}
              onChange={(e) => setIntro(e.target.value)}
              aria-describedby={fieldDescribedBy(ids.intro, { error: dirty ? errors.intro : undefined })}
              className={cn(inputClass, "resize-y")}
            />
          </Field>
          <Field id={ids.handoff} label="Hand-off message" error={dirty ? errors.handoff : undefined}>
            <textarea
              id={ids.handoff}
              rows={3}
              value={handoff}
              onChange={(e) => setHandoff(e.target.value)}
              aria-describedby={fieldDescribedBy(ids.handoff, { error: dirty ? errors.handoff : undefined })}
              className={cn(inputClass, "resize-y")}
            />
          </Field>
          {canEdit ? (
            <div className="flex items-center gap-3">
              <Button type="submit" variant="primary" size="sm" loading={update.isPending} disabled={!dirty}>
                Save messages
              </Button>
              {update.isError ? (
                <span role="alert" className="text-sm text-danger-text">
                  {describeError(update.error)}
                </span>
              ) : justSaved && !dirty ? (
                <span role="status" className="inline-flex items-center gap-1 text-sm text-lime-text">
                  <SuccessCheck />
                  Saved
                </span>
              ) : null}
            </div>
          ) : null}
        </fieldset>
        <div className="space-y-2">
          <p className="text-sm font-medium">Welcome menu preview</p>
          <div className="rounded-2xl bg-surface-2 p-4">
            <div className="max-w-sm rounded-2xl rounded-br-md bg-lime-soft px-3.5 py-2 text-[13.5px] leading-relaxed whitespace-pre-wrap ring-1 ring-inset ring-lime-strong/30">
              <WhatsAppText text={menuPreview} />
            </div>
          </div>
          <p className="text-xs text-ink-muted">Customers reply with a number or a course name to get that reply.</p>
        </div>
      </form>
    </SectionCard>
  );
}

// ---------------------------------------------------------------------------

/**
 * Special-case keywords. Saved through /settings, but kept on the Replies page because
 * they decide what an incoming message triggers — a hand-off, an opt-out, or the welcome
 * menu — right next to the replies they sit in front of.
 */
function SpecialKeywords({
  settings,
  canEdit,
  justSaved,
  onSaved,
}: {
  settings: BusinessSettings;
  canEdit: boolean;
  justSaved: boolean;
  onSaved: (version: string) => void;
}) {
  const update = useUpdateSettings();
  const [handoff, setHandoff] = useState(settings.handoffKeywords);
  const [optOut, setOptOut] = useState(settings.optOutKeywords);
  const [greeting, setGreeting] = useState(settings.greetingKeywords);
  const same = (a: string[], b: string[]) => JSON.stringify(a) === JSON.stringify(b);
  const dirty = !same(handoff, settings.handoffKeywords) || !same(optOut, settings.optOutKeywords) || !same(greeting, settings.greetingKeywords);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!dirty) return;
    const input: Partial<Pick<BusinessSettings, "handoffKeywords" | "optOutKeywords" | "greetingKeywords">> = {};
    if (!same(handoff, settings.handoffKeywords)) input.handoffKeywords = handoff;
    if (!same(optOut, settings.optOutKeywords)) input.optOutKeywords = optOut;
    if (!same(greeting, settings.greetingKeywords)) input.greetingKeywords = greeting;
    update.mutate(input, { onSuccess: (saved) => onSaved(saved.updatedAt) });
  }

  return (
    <SectionCard title="Keywords for special cases" description="Whole words or phrases, any case. These are checked before the reply library.">
      <form onSubmit={submit} className="space-y-4">
        <fieldset disabled={!canEdit || update.isPending} className="space-y-4">
          <legend className="sr-only">Special-case keywords</legend>
          <ChipsInput
            label="Hand to a person"
            values={handoff}
            onChange={(v) => setHandoff(v)}
            maxItems={100}
            hint="Sends the hand-off message, pauses auto-reply and alerts your team."
          />
          <ChipsInput
            label="Opt out"
            values={optOut}
            onChange={(v) => setOptOut(v)}
            maxItems={20}
            hint="Only when the whole message is one of these (so “bus stop” doesn't opt anyone out). Marks the lead Opted-out and stops automated replies."
          />
          <ChipsInput
            label="Greetings"
            values={greeting}
            onChange={(v) => setGreeting(v)}
            maxItems={50}
            hint="A message that's only a greeting gets the welcome menu once, then nothing."
          />
          {canEdit ? (
            <div className="flex items-center gap-3">
              <Button type="submit" variant="primary" size="sm" loading={update.isPending} disabled={!dirty}>
                Save keywords
              </Button>
              {update.isError ? (
                <span role="alert" className="text-sm text-danger-text">
                  {describeError(update.error)}
                </span>
              ) : justSaved && !dirty ? (
                <span role="status" className="inline-flex items-center gap-1 text-sm text-lime-text">
                  <SuccessCheck />
                  Saved
                </span>
              ) : null}
            </div>
          ) : null}
        </fieldset>
      </form>
    </SectionCard>
  );
}

export function RepliesSkeleton() {
  return (
    <div role="status" className="space-y-3">
      <span className="sr-only">Loading replies…</span>
      {[0, 1, 2].map((i) => (
        <Skeleton key={i} className="h-32 w-full rounded-card" />
      ))}
    </div>
  );
}
