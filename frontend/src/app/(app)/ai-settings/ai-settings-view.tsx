"use client";

import { useId, useState, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import { Check, Eye, Plus, RefreshCw, Trash2, X } from "lucide-react";
import type { UpdateBusinessContextInput } from "@/lib/api/contract";
import { describeError, isApiError } from "@/lib/api/errors";
import type { AiTone, BusinessContext } from "@/lib/api/types";
import { AI_CONTEXT_LIMITS as L } from "@/lib/domain/limits";
import { formatFull, formatRelativeShort } from "@/lib/format";
import { cn } from "@/lib/cn";
import { useCurrentUser, useWorkspace } from "@/lib/session/session-context";
import { useBusinessContext, useUpdateBusinessContext } from "@/features/ai-settings/use-business-context";
import { validateBusinessContext } from "@/features/ai-settings/validate-context";
import { Button } from "@/components/ui/button";
import { Field, fieldDescribedBy, inputClass } from "@/components/ui/field";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/ui/states";

type Draft = UpdateBusinessContextInput;

function draftFrom(context: BusinessContext): Draft {
  return structuredClone({
    about: context.about,
    catalog: context.catalog,
    faqs: context.faqs,
    hours: context.hours,
    deliveryAndPayment: context.deliveryAndPayment,
    tone: context.tone,
    greeting: context.greeting,
    handoffTopics: context.handoffTopics,
  });
}

const sameDraft = (a: Draft, b: Draft) => JSON.stringify(a) === JSON.stringify(b);
const newId = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : String(Math.random()));

const TONES: { value: AiTone; label: string; description: string }[] = [
  { value: "FRIENDLY", label: "Friendly", description: "Warm and relaxed, like a helpful shop assistant." },
  { value: "PROFESSIONAL", label: "Professional", description: "Polite, clear and to the point." },
  { value: "PLAYFUL", label: "Playful", description: "Light and upbeat, with the odd emoji." },
];

/** AI settings: the business information the AI answers customers from. */
export function AiSettingsView() {
  const context = useBusinessContext();

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="space-y-1">
        <h1 className="font-display text-2xl font-medium tracking-tight md:text-[1.75rem]">AI settings</h1>
        <p className="text-sm text-ink-muted">
          What the AI knows about your business. It answers customers from this, and hands anything else to a person.
        </p>
      </div>

      {context.isPending ? (
        <AiSettingsSkeleton />
      ) : context.isError ? (
        <ErrorState
          title="Couldn't load the AI settings"
          error={context.error}
          onRetry={() => void context.refetch()}
          retrying={context.isRefetching}
        />
      ) : (
        // key: start a fresh draft if the workspace's settings are replaced wholesale.
        <AiSettingsForm key={context.data.businessId} context={context.data} />
      )}
    </div>
  );
}

function AiSettingsForm({ context }: { context: BusinessContext }) {
  const { can } = useWorkspace();
  const user = useCurrentUser();
  const canEdit = can("business-context:edit");
  const save = useUpdateBusinessContext();
  const ids = { about: useId(), hours: useId(), delivery: useId(), greeting: useId(), topic: useId() };

  const [draft, setDraft] = useState<Draft>(() => draftFrom(context));
  const [baseVersion, setBaseVersion] = useState(context.updatedAt);
  const [submitted, setSubmitted] = useState(false);
  const [serverErrors, setServerErrors] = useState<Record<string, string>>({});
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [topicDraft, setTopicDraft] = useState("");

  const base = draftFrom(context);
  const dirty = !sameDraft(draft, base);
  const staleRemote = context.updatedAt !== baseVersion;

  // A teammate saved meanwhile: take their version unless there are unsaved edits here.
  if (staleRemote && !dirty) {
    setBaseVersion(context.updatedAt);
    setDraft(draftFrom(context));
  }

  const errors = { ...serverErrors, ...(submitted ? validateBusinessContext(draft) : {}) };

  function patch(next: Partial<Draft>) {
    setDraft((d) => ({ ...d, ...next }));
    setSavedAt(null);
  }

  function clearError(key: string) {
    setServerErrors((e) => {
      if (!(key in e)) return e;
      const rest = { ...e };
      delete rest[key];
      return rest;
    });
  }

  function discard() {
    setDraft(draftFrom(context));
    setBaseVersion(context.updatedAt);
    setSubmitted(false);
    setServerErrors({});
  }

  function addTopic() {
    const topic = topicDraft.trim();
    if (!topic) return;
    if (!draft.handoffTopics.some((t) => t.toLowerCase() === topic.toLowerCase())) {
      patch({ handoffTopics: [...draft.handoffTopics, topic] });
    }
    setTopicDraft("");
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSubmitted(true);
    if (!canEdit || !dirty || Object.keys(validateBusinessContext(draft)).length > 0) return;
    try {
      const saved = await save.mutateAsync(draft);
      setBaseVersion(saved.updatedAt);
      setDraft(draftFrom(saved));
      setSubmitted(false);
      setServerErrors({});
      setSavedAt(saved.updatedAt);
    } catch (error) {
      if (isApiError(error) && error.fields) setServerErrors(error.fields);
    }
  }

  const updatedBy = context.updatedBy ? (context.updatedBy.id === user.id ? "you" : context.updatedBy.name) : null;

  return (
    <form onSubmit={submit} noValidate className="space-y-5" aria-label="AI settings">
      {!canEdit ? (
        <p role="status" className="flex items-center gap-2 rounded-2xl bg-surface-3 px-4 py-3 text-sm text-ink-muted">
          <Eye className="size-4 shrink-0" aria-hidden />
          You can view these settings. Only owners can change them.
        </p>
      ) : null}

      {staleRemote && dirty ? (
        <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-warning-soft px-4 py-2.5 text-sm text-warning">
          <span>Someone else saved changes while you were editing.</span>
          <Button size="sm" variant="ghost" onClick={discard} icon={<RefreshCw className="size-4" aria-hidden />}>
            Load theirs
          </Button>
        </div>
      ) : null}

      <fieldset disabled={!canEdit || save.isPending} className="space-y-5">
        <legend className="sr-only">Business information for the AI</legend>

        <Section title="About your business" description="A few sentences on what you do and who you serve.">
          <Field
            id={ids.about}
            label="Description"
            error={errors.about}
            hint={`${draft.about.length} / ${L.about}`}
          >
            <textarea
              id={ids.about}
              rows={3}
              value={draft.about}
              onChange={(e) => {
                patch({ about: e.target.value });
                clearError("about");
              }}
              aria-invalid={errors.about ? true : undefined}
              aria-describedby={fieldDescribedBy(ids.about, { error: errors.about, hint: "x" })}
              className={cn(inputClass, "resize-y")}
            />
          </Field>
        </Section>

        <Section
          title="Products and prices"
          description="The AI quotes these exactly. Leave out anything it shouldn't sell."
          action={
            <Button
              size="sm"
              variant="primary"
              icon={<Plus className="size-4" aria-hidden />}
              disabled={draft.catalog.length >= L.catalogItems}
              onClick={() => patch({ catalog: [...draft.catalog, { id: newId(), name: "", price: "", details: "" }] })}
            >
              Add product
            </Button>
          }
        >
          {errors.catalog ? <p className="text-sm text-danger-text">{errors.catalog}</p> : null}
          {draft.catalog.length === 0 ? (
            <p className="text-sm text-ink-muted">No products yet. Add the ones customers ask about most.</p>
          ) : (
            <ul className="space-y-3">
              {draft.catalog.map((item, i) => (
                <li key={item.id} className="space-y-2 rounded-2xl border border-line bg-surface-2 p-3">
                  <div className="flex items-start gap-2">
                    <RowInput
                      label={`Product ${i + 1} name`}
                      placeholder="Product name"
                      value={item.name}
                      error={errors[`catalog.${i}.name`]}
                      className="flex-1"
                      onChange={(value) => {
                        patch({ catalog: draft.catalog.map((c, j) => (j === i ? { ...c, name: value } : c)) });
                        clearError(`catalog.${i}.name`);
                      }}
                    />
                    <RowInput
                      label={`Product ${i + 1} price`}
                      placeholder="₦0"
                      value={item.price}
                      error={errors[`catalog.${i}.price`]}
                      className="w-28 sm:w-36"
                      onChange={(value) => patch({ catalog: draft.catalog.map((c, j) => (j === i ? { ...c, price: value } : c)) })}
                    />
                    <RemoveButton
                      label={`Remove ${item.name || `product ${i + 1}`}`}
                      onClick={() => patch({ catalog: draft.catalog.filter((_, j) => j !== i) })}
                    />
                  </div>
                  <RowInput
                    label={`Product ${i + 1} details`}
                    placeholder="Size, who it's for, how to use it (optional)"
                    value={item.details}
                    error={errors[`catalog.${i}.details`]}
                    onChange={(value) => patch({ catalog: draft.catalog.map((c, j) => (j === i ? { ...c, details: value } : c)) })}
                  />
                </li>
              ))}
            </ul>
          )}
        </Section>

        <Section
          title="Common questions"
          description="Questions customers ask often, with the answer the AI should give."
          action={
            <Button
              size="sm"
              variant="primary"
              icon={<Plus className="size-4" aria-hidden />}
              disabled={draft.faqs.length >= L.faqs}
              onClick={() => patch({ faqs: [...draft.faqs, { id: newId(), question: "", answer: "" }] })}
            >
              Add question
            </Button>
          }
        >
          {errors.faqs ? <p className="text-sm text-danger-text">{errors.faqs}</p> : null}
          {draft.faqs.length === 0 ? (
            <p className="text-sm text-ink-muted">No questions yet.</p>
          ) : (
            <ul className="space-y-3">
              {draft.faqs.map((faq, i) => (
                <li key={faq.id} className="space-y-2 rounded-2xl border border-line bg-surface-2 p-3">
                  <div className="flex items-start gap-2">
                    <RowInput
                      label={`Question ${i + 1}`}
                      placeholder="Question"
                      value={faq.question}
                      error={errors[`faqs.${i}.question`]}
                      className="flex-1"
                      onChange={(value) => {
                        patch({ faqs: draft.faqs.map((f, j) => (j === i ? { ...f, question: value } : f)) });
                        clearError(`faqs.${i}.question`);
                      }}
                    />
                    <RemoveButton
                      label={`Remove question ${i + 1}`}
                      onClick={() => patch({ faqs: draft.faqs.filter((_, j) => j !== i) })}
                    />
                  </div>
                  <RowInput
                    multiline
                    label={`Answer ${i + 1}`}
                    placeholder="Answer"
                    value={faq.answer}
                    error={errors[`faqs.${i}.answer`]}
                    onChange={(value) => {
                      patch({ faqs: draft.faqs.map((f, j) => (j === i ? { ...f, answer: value } : f)) });
                      clearError(`faqs.${i}.answer`);
                    }}
                  />
                </li>
              ))}
            </ul>
          )}
        </Section>

        <Section title="Hours, delivery and payment">
          <Field id={ids.hours} label="Opening hours" error={errors.hours}>
            <input
              id={ids.hours}
              value={draft.hours}
              onChange={(e) => patch({ hours: e.target.value })}
              placeholder="e.g. Monday to Saturday, 9am to 6pm"
              aria-invalid={errors.hours ? true : undefined}
              aria-describedby={fieldDescribedBy(ids.hours, { error: errors.hours })}
              className={inputClass}
            />
          </Field>
          <Field
            id={ids.delivery}
            label="Delivery and payment"
            error={errors.deliveryAndPayment}
            hint="Areas, times, fees and how customers pay."
          >
            <textarea
              id={ids.delivery}
              rows={3}
              value={draft.deliveryAndPayment}
              onChange={(e) => patch({ deliveryAndPayment: e.target.value })}
              aria-invalid={errors.deliveryAndPayment ? true : undefined}
              aria-describedby={fieldDescribedBy(ids.delivery, { error: errors.deliveryAndPayment, hint: "x" })}
              className={cn(inputClass, "resize-y")}
            />
          </Field>
        </Section>

        <Section title="How the AI talks">
          <div role="radiogroup" aria-label="Tone" className="grid gap-2 sm:grid-cols-3">
            {TONES.map((tone) => (
              <label
                key={tone.value}
                className={cn(
                  "flex cursor-pointer flex-col gap-1 rounded-2xl border p-3 text-sm transition-colors",
                  draft.tone === tone.value ? "border-ink bg-lime-soft" : "border-line hover:border-line-strong",
                )}
              >
                <span className="flex items-center gap-2 font-medium">
                  <input
                    type="radio"
                    name="tone"
                    value={tone.value}
                    checked={draft.tone === tone.value}
                    onChange={() => patch({ tone: tone.value })}
                    className="size-4 accent-[var(--color-ink)]"
                  />
                  {tone.label}
                </span>
                <span className="text-xs text-ink-muted">{tone.description}</span>
              </label>
            ))}
          </div>
          <Field
            id={ids.greeting}
            label="First message to new customers"
            error={errors.greeting}
            hint={`${draft.greeting.length} / ${L.greeting}`}
          >
            <textarea
              id={ids.greeting}
              rows={2}
              value={draft.greeting}
              onChange={(e) => patch({ greeting: e.target.value })}
              aria-invalid={errors.greeting ? true : undefined}
              aria-describedby={fieldDescribedBy(ids.greeting, { error: errors.greeting, hint: "x" })}
              className={cn(inputClass, "resize-y")}
            />
          </Field>
        </Section>

        <Section
          title="Always hand to a person"
          description="If a customer's message mentions one of these, the AI stops and asks a person to take over. Payments, refunds and sensitive topics (allergies, complaints) always go to a person anyway."
        >
          {draft.handoffTopics.length ? (
            <ul aria-label="Hand-off topics" className="flex flex-wrap gap-2">
              {draft.handoffTopics.map((topic) => (
                <li key={topic}>
                  <span className="inline-flex h-8 items-center gap-1 rounded-full bg-surface-3 pr-1 pl-3 text-xs font-medium">
                    {topic}
                    {canEdit ? (
                      <button
                        type="button"
                        aria-label={`Remove topic: ${topic}`}
                        onClick={() => patch({ handoffTopics: draft.handoffTopics.filter((t) => t !== topic) })}
                        className="rounded-full p-1 text-ink-muted hover:bg-line hover:text-ink"
                      >
                        <X className="size-3.5" aria-hidden />
                      </button>
                    ) : null}
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
          {errors.handoffTopics ? <p className="text-sm text-danger-text">{errors.handoffTopics}</p> : null}
          {canEdit ? (
            <div className="flex gap-2">
              <label htmlFor={ids.topic} className="sr-only">
                New hand-off topic
              </label>
              <input
                id={ids.topic}
                value={topicDraft}
                maxLength={L.handoffTopic}
                onChange={(e) => setTopicDraft(e.target.value)}
                onKeyDown={(e: KeyboardEvent<HTMLInputElement>) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addTopic();
                  }
                }}
                placeholder="e.g. wholesale"
                className={cn(inputClass, "flex-1")}
              />
              <Button onClick={addTopic} disabled={!topicDraft.trim() || draft.handoffTopics.length >= L.handoffTopics}>
                Add
              </Button>
            </div>
          ) : null}
        </Section>
      </fieldset>

      <p className="text-xs text-ink-subtle">
        {updatedBy ? (
          <>
            Last saved by {updatedBy} ·{" "}
            <time dateTime={context.updatedAt} title={formatFull(context.updatedAt)}>
              {formatRelativeShort(context.updatedAt)}
            </time>
          </>
        ) : null}
      </p>

      {save.isError && !(isApiError(save.error) && save.error.fields) ? (
        <p role="alert" className="rounded-xl bg-danger-soft px-4 py-2.5 text-sm text-danger-text">
          {describeError(save.error)}
        </p>
      ) : null}

      {canEdit && dirty ? (
        // Floats above the phone's bottom bar; always in reach while editing a long form.
        <div className="glass sticky bottom-24 z-10 flex items-center gap-2 rounded-full py-2 pr-2 pl-5 md:bottom-4">
          <p className="min-w-0 flex-1 text-sm text-ink-muted">
            {submitted && Object.keys(errors).length > 0 ? "Fix the highlighted fields to save." : "Unsaved changes"}
          </p>
          <Button variant="ghost" size="sm" onClick={discard} disabled={save.isPending}>
            Discard
          </Button>
          <Button type="submit" variant="primary" size="sm" loading={save.isPending}>
            Save
          </Button>
        </div>
      ) : savedAt ? (
        <p role="status" className="inline-flex items-center gap-1 text-sm text-lime-text">
          <Check className="size-4" aria-hidden />
          Saved. The AI uses this from its next reply.
        </p>
      ) : null}
    </form>
  );
}

function Section({
  title,
  description,
  action,
  children,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="space-y-4 rounded-card border border-line bg-surface p-5 shadow-sm">
      <header className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-[15px] font-medium">{title}</h2>
          {description ? <p className="text-xs text-ink-muted">{description}</p> : null}
        </div>
        {action}
      </header>
      {children}
    </section>
  );
}

function RowInput({
  label,
  value,
  onChange,
  placeholder,
  error,
  multiline = false,
  className,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  error?: string;
  multiline?: boolean;
  className?: string;
}) {
  const id = useId();
  const common = {
    id,
    value,
    placeholder,
    "aria-label": label,
    "aria-invalid": error ? true : undefined,
    "aria-describedby": error ? `${id}-error` : undefined,
  };
  return (
    <div className={cn("space-y-1", className)}>
      {multiline ? (
        <textarea {...common} rows={2} onChange={(e) => onChange(e.target.value)} className={cn(inputClass, "resize-y")} />
      ) : (
        <input {...common} onChange={(e) => onChange(e.target.value)} className={inputClass} />
      )}
      {error ? (
        <p id={`${id}-error`} className="text-xs text-danger-text">
          {error}
        </p>
      ) : null}
    </div>
  );
}

function RemoveButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className="mt-1.5 shrink-0 rounded-full p-2 text-ink-muted transition-colors hover:bg-danger-soft hover:text-danger-text"
    >
      <Trash2 className="size-4" aria-hidden />
    </button>
  );
}

function AiSettingsSkeleton() {
  return (
    <div role="status" className="space-y-5">
      <span className="sr-only">Loading AI settings…</span>
      {[0, 1, 2].map((i) => (
        <div key={i} aria-hidden className="space-y-3 rounded-card border border-line bg-surface p-5">
          <Skeleton className="h-4 w-40" />
          <Skeleton className="h-3 w-64" />
          <Skeleton className="h-20 w-full rounded-xl" />
        </div>
      ))}
    </div>
  );
}
