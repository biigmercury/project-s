"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { X } from "lucide-react";
import type { ReplyInput } from "@/lib/api/contract";
import { describeError, isApiError } from "@/lib/api/errors";
import type { Reply } from "@/lib/api/types";
import { REPLY_LIMITS as L } from "@/lib/domain/limits";
import { normalize } from "@/lib/domain/matcher";
import { cn } from "@/lib/cn";
import { useSaveReply } from "@/features/replies/use-replies";
import { Button } from "@/components/ui/button";
import { ChipsInput } from "@/components/ui/chips-input";
import { Field, fieldDescribedBy, inputClass } from "@/components/ui/field";
import { Switch } from "@/components/ui/switch";
import { WhatsAppText } from "@/components/conversation/whatsapp-text";

type Errors = Partial<Record<"title" | "menuLabel" | "body" | "keywords" | "priority", string>>;

function validate(input: ReplyInput): Errors {
  const e: Errors = {};
  if (!input.title.trim()) e.title = "Give the reply a title, e.g. Data Analytics Training.";
  else if (input.title.trim().length > L.title) e.title = `Use ${L.title} characters or fewer.`;
  if (!input.menuLabel.trim()) e.menuLabel = "Name it for the welcome menu, e.g. Data Analytics.";
  else if (input.menuLabel.trim().length > L.menuLabel) e.menuLabel = `Use ${L.menuLabel} characters or fewer.`;
  if (!input.body.trim()) e.body = "Write the message customers will receive.";
  else if (input.body.length > L.body) e.body = `${input.body.length - L.body} characters over the ${L.body} limit.`;
  if (input.keywords.length === 0) e.keywords = "Add at least one keyword or phrase that should trigger this reply.";
  if (!Number.isInteger(input.priority) || (input.priority ?? 0) < -100 || (input.priority ?? 0) > 100) {
    e.priority = "Use a whole number from -100 to 100.";
  }
  return e;
}

/**
 * Create or edit a reply (FR-03) in a modal. The message is sent exactly as
 * written, so the preview shows it the way WhatsApp will.
 */
export function ReplyEditor({ reply, onClose }: { reply: Reply | null; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const ids = { title: useId(), menu: useId(), body: useId(), priority: useId(), heading: useId() };
  const save = useSaveReply();
  const [draft, setDraft] = useState<ReplyInput>(() =>
    reply
      ? { title: reply.title, menuLabel: reply.menuLabel, body: reply.body, keywords: reply.keywords, priority: reply.priority, active: reply.active }
      : { title: "", menuLabel: "", body: "", keywords: [], priority: 0, active: true },
  );
  const [submitted, setSubmitted] = useState(false);
  const [serverError, setServerError] = useState<{ field: keyof Errors | null; message: string } | null>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
    return () => {
      if (dialog?.open) dialog.close();
    };
  }, []);

  const errors: Errors = submitted ? validate(draft) : {};
  if (serverError?.field && !errors[serverError.field]) errors[serverError.field] = serverError.message;

  function patch(next: Partial<ReplyInput>) {
    setDraft((d) => ({ ...d, ...next }));
    setServerError(null);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSubmitted(true);
    if (Object.keys(validate(draft)).length) return;
    try {
      await save.mutateAsync({
        id: reply?.id ?? null,
        input: { ...draft, title: draft.title.trim(), menuLabel: draft.menuLabel.trim(), keywords: draft.keywords },
      });
      onClose();
    } catch (error) {
      // 409: a keyword already belongs to another reply; 400s name their field.
      if (isApiError(error) && error.code === "CONFLICT") setServerError({ field: "keywords", message: error.message });
      else if (isApiError(error) && error.field && ["title", "menuLabel", "body", "keywords", "priority"].includes(error.field.name)) {
        setServerError({ field: error.field.name as keyof Errors, message: error.field.message });
      } else setServerError({ field: null, message: describeError(error) });
    }
  }

  return (
    <dialog
      ref={ref}
      aria-labelledby={ids.heading}
      onCancel={(event) => {
        event.preventDefault();
        if (!save.isPending) onClose();
      }}
      className="m-auto h-[min(100dvh,52rem)] w-full max-w-4xl rounded-none border border-line bg-surface p-0 text-ink shadow-2xl sm:h-[min(92dvh,52rem)] sm:w-[calc(100%-2rem)] sm:rounded-card"
    >
      <form onSubmit={submit} noValidate className="flex h-full flex-col">
        <header className="flex items-center justify-between gap-3 border-b border-line px-5 py-4">
          <h2 id={ids.heading} className="font-display text-lg font-medium">
            {reply ? `Edit “${reply.title}”` : "New reply"}
          </h2>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-full p-2 text-ink-muted hover:bg-surface-3 hover:text-ink">
            <X className="size-5" aria-hidden />
          </button>
        </header>

        <div className="grid min-h-0 flex-1 gap-5 overflow-y-auto p-5 md:grid-cols-[minmax(0,1fr)_minmax(0,0.9fr)]">
          <fieldset disabled={save.isPending} className="space-y-4">
            <legend className="sr-only">Reply details</legend>
            <Field id={ids.title} label="Title" error={errors.title} hint="Only your team sees this.">
              <input
                id={ids.title}
                value={draft.title}
                onChange={(e) => patch({ title: e.target.value })}
                maxLength={L.title + 20}
                aria-invalid={errors.title ? true : undefined}
                aria-describedby={fieldDescribedBy(ids.title, { error: errors.title, hint: "x" })}
                className={inputClass}
              />
            </Field>
            <Field id={ids.menu} label="Name in the welcome menu" error={errors.menuLabel} hint="Customers see this in the numbered menu.">
              <input
                id={ids.menu}
                value={draft.menuLabel}
                onChange={(e) => patch({ menuLabel: e.target.value })}
                aria-invalid={errors.menuLabel ? true : undefined}
                aria-describedby={fieldDescribedBy(ids.menu, { error: errors.menuLabel, hint: "x" })}
                className={inputClass}
              />
            </Field>
            <Field
              id={ids.body}
              label="Message"
              error={errors.body}
              hint={`Sent exactly as written. *bold*, _italic_ and links work. ${draft.body.length} / ${L.body}`}
            >
              <textarea
                id={ids.body}
                rows={10}
                value={draft.body}
                onChange={(e) => patch({ body: e.target.value })}
                aria-invalid={errors.body ? true : undefined}
                aria-describedby={fieldDescribedBy(ids.body, { error: errors.body, hint: "x" })}
                className={cn(inputClass, "resize-y font-mono text-[13px]")}
              />
            </Field>
            <ChipsInput
              label="Keywords and phrases"
              values={draft.keywords}
              onChange={(keywords) => patch({ keywords })}
              placeholder="e.g. data analytics, power bi"
              maxLength={L.keyword}
              maxItems={L.keywords}
              error={errors.keywords}
              hint="Whole words or phrases, any case. A keyword can only belong to one reply."
            />
            <Field
              id={ids.priority}
              label="Priority"
              error={errors.priority}
              hint="When one message matches several replies, higher priority is sent first (up to your limit per message)."
            >
              <input
                id={ids.priority}
                type="number"
                min={-100}
                max={100}
                step={1}
                value={draft.priority ?? 0}
                onChange={(e) => patch({ priority: Number(e.target.value) })}
                aria-invalid={errors.priority ? true : undefined}
                aria-describedby={fieldDescribedBy(ids.priority, { error: errors.priority, hint: "x" })}
                className={cn(inputClass, "w-32")}
              />
            </Field>
            <Switch
              checked={draft.active ?? true}
              onChange={(active) => patch({ active })}
              label="Active"
              description="Turned-off replies are never sent and don't appear in the welcome menu."
            />
          </fieldset>

          <div className="space-y-2">
            <p className="text-sm font-medium">Preview</p>
            <div className="rounded-2xl bg-surface-2 p-4">
              {draft.body.trim() ? (
                <div className="ml-auto max-w-[90%] rounded-2xl rounded-br-md bg-lime-soft px-3.5 py-2 text-[13.5px] leading-relaxed break-words whitespace-pre-wrap ring-1 ring-inset ring-lime-strong/30">
                  <WhatsAppText text={draft.body} />
                </div>
              ) : (
                <p className="text-sm text-ink-subtle">Your message will show here as customers will see it.</p>
              )}
            </div>
            {draft.keywords.length ? (
              <p className="text-xs text-ink-muted">
                Matches messages containing:{" "}
                {draft.keywords.map((k) => (
                  <code key={k} className="mr-1 rounded bg-surface-3 px-1 py-0.5 text-[11px]">
                    {normalize(k)}
                  </code>
                ))}
              </p>
            ) : null}
          </div>
        </div>

        <footer className="flex items-center gap-2 border-t border-line px-5 py-3">
          <p role={serverError && !serverError.field ? "alert" : undefined} className="min-w-0 flex-1 text-sm text-danger-text">
            {serverError && !serverError.field ? serverError.message : null}
          </p>
          <Button variant="ghost" onClick={onClose} disabled={save.isPending}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" loading={save.isPending}>
            {reply ? "Save reply" : "Add reply"}
          </Button>
        </footer>
      </form>
    </dialog>
  );
}
