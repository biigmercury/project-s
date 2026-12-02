"use client";

import { useId, useState, type FormEvent } from "react";
import { Check, RefreshCw, Trash2 } from "lucide-react";
import type { UpdateLeadInput } from "@/lib/api/contract";
import { describeError, isApiError } from "@/lib/api/errors";
import type { Lead, LeadStatus, Member } from "@/lib/api/types";
import {
  LEAD_STATUSES,
  LEAD_STATUS_DESCRIPTION,
  LEAD_STATUS_LABEL,
  isOutcomeStatus,
} from "@/lib/domain/lead-status";
import { MAX_LEAD_NAME_LENGTH, MAX_LEAD_SOURCE_LENGTH, MAX_NOTES_LENGTH } from "@/lib/domain/limits";
import {
  formatFull,
  formatPhone,
  formatRelativeShort,
  fromDateTimeLocalValue,
  toDateTimeLocalValue,
} from "@/lib/format";
import { cn } from "@/lib/cn";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Field, fieldDescribedBy, inputClass } from "@/components/ui/field";
import { followUpPresets } from "@/features/leads/follow-up-presets";

interface LeadDetailsPanelProps {
  lead: Lead;
  members: Member[] | undefined;
  currentUserId: string;
  canEdit: boolean;
  saving: boolean;
  onSave: (input: UpdateLeadInput) => Promise<Lead>;
  /** Owner only (FR-15); omitted for staff. */
  onDelete?: () => Promise<void>;
  deleting?: boolean;
}

interface Draft {
  name: string;
  source: string;
  status: LeadStatus;
  assigneeId: string;
  followUpDueAt: string; // datetime-local value
  notes: string;
}

type DraftErrors = Partial<Record<keyof Draft, string>>;

function draftFromLead(lead: Lead): Draft {
  return {
    name: lead.name ?? "",
    source: lead.source ?? "",
    status: lead.status,
    assigneeId: lead.assignee?.id ?? "",
    followUpDueAt: toDateTimeLocalValue(lead.followUpDueAt),
    notes: lead.notes ?? "",
  };
}

function validate(draft: Draft): DraftErrors {
  const errors: DraftErrors = {};
  if (draft.name.trim().length > MAX_LEAD_NAME_LENGTH) {
    errors.name = `Use ${MAX_LEAD_NAME_LENGTH} characters or fewer.`;
  }
  if (draft.source.trim().length > MAX_LEAD_SOURCE_LENGTH) {
    errors.source = `Use ${MAX_LEAD_SOURCE_LENGTH} characters or fewer.`;
  }
  if (draft.status === "FOLLOW_UP" && !draft.assigneeId) {
    errors.assigneeId = "Choose who will follow up. Follow-up leads need an owner.";
  }
  if (draft.status === "FOLLOW_UP" && !draft.followUpDueAt) {
    errors.followUpDueAt = "Pick a due date and time. Follow-up leads need one.";
  } else if (draft.followUpDueAt && !fromDateTimeLocalValue(draft.followUpDueAt)) {
    errors.followUpDueAt = "Enter a valid date and time.";
  }
  if (draft.notes.length > MAX_NOTES_LENGTH) {
    errors.notes = `Notes are ${draft.notes.length - MAX_NOTES_LENGTH} characters over the ${MAX_NOTES_LENGTH} limit.`;
  }
  return errors;
}

/** Only send fields that changed, so we never overwrite a teammate's unrelated edit. */
function diff(draft: Draft, lead: Lead): UpdateLeadInput {
  const base = draftFromLead(lead);
  const input: UpdateLeadInput = {};
  if (draft.name.trim() !== base.name.trim()) input.name = draft.name.trim() || null;
  if (draft.source.trim() !== base.source.trim()) input.source = draft.source.trim() || null;
  if (draft.status !== base.status) input.status = draft.status;
  if (draft.assigneeId !== base.assigneeId) input.assigneeId = draft.assigneeId || null;
  if (draft.followUpDueAt !== base.followUpDueAt) input.followUpDueAt = fromDateTimeLocalValue(draft.followUpDueAt);
  if (draft.notes !== base.notes) input.notes = draft.notes.trim() ? draft.notes : null;
  return input;
}

export function LeadDetailsPanel({
  lead,
  members,
  currentUserId,
  canEdit,
  saving,
  onSave,
  onDelete,
  deleting = false,
}: LeadDetailsPanelProps) {
  const ids = {
    name: useId(),
    source: useId(),
    status: useId(),
    assignee: useId(),
    due: useId(),
    notes: useId(),
  };
  const [draft, setDraft] = useState<Draft>(() => draftFromLead(lead));
  // The API has no updatedAt on leads, so the editable fields themselves are the version.
  const version = JSON.stringify(draftFromLead(lead));
  const [baseVersion, setBaseVersion] = useState(version);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const [serverErrors, setServerErrors] = useState<DraftErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState<string | null>(null);

  const changes = diff(draft, lead);
  const dirty = Object.keys(changes).length > 0;
  const staleRemote = version !== baseVersion;

  // Someone else (or polling) updated the lead: adopt it unless the user has unsaved edits.
  if (staleRemote && !dirty) {
    setBaseVersion(version);
    setDraft(draftFromLead(lead));
  }

  const clientErrors = submitted ? validate(draft) : {};
  const errors: DraftErrors = { ...serverErrors, ...clientErrors };

  function update<K extends keyof Draft>(key: K, value: Draft[K]) {
    setDraft((d) => ({ ...d, [key]: value }));
    setServerErrors((e) => ({ ...e, [key]: undefined }));
    setSavedAt(null);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSubmitted(true);
    setFormError(null);
    if (Object.keys(validate(draft)).length > 0 || !dirty) return;
    try {
      const saved = await onSave(changes);
      setBaseVersion(JSON.stringify(draftFromLead(saved)));
      setDraft(draftFromLead(saved));
      setSubmitted(false);
      setServerErrors({});
      setSavedAt(new Date().toISOString());
    } catch (error) {
      // 400s name their field ("assigneeId: …"); show those next to the field.
      const field = isApiError(error) ? error.field : null;
      if (field && field.name in draftFromLead(lead)) {
        setServerErrors({ [field.name]: field.message });
      } else {
        setFormError(describeError(error));
      }
    }
  }

  function loadLatest() {
    setBaseVersion(version);
    setDraft(draftFromLead(lead));
    setServerErrors({});
    setSubmitted(false);
  }

  const followUpRequired = draft.status === "FOLLOW_UP";
  // Recomputed on each render; the panel re-renders on every keystroke and poll.
  const presets = followUpPresets();
  const hints = {
    name: "Optional. Shown instead of the WhatsApp name.",
    source: "Where they found you, e.g. Instagram. Set automatically by your source rules.",
    status: LEAD_STATUS_DESCRIPTION[draft.status],
    due: isOutcomeStatus(draft.status)
      ? "Converted, lost and opted-out leads are left out of the follow-up queue."
      : "Follow-ups are manual. Nothing is sent automatically.",
    notes: `${draft.notes.length.toLocaleString()} / ${MAX_NOTES_LENGTH.toLocaleString()}`,
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-5" aria-label="Lead details">
      <dl className="grid grid-cols-2 gap-3 rounded-2xl bg-surface-2 p-4 text-sm">
        <div>
          <dt className="text-xs text-ink-subtle">WhatsApp</dt>
          <dd className="font-medium tabular-nums">{formatPhone(lead.phone) ?? "Unknown"}</dd>
        </div>
        <div>
          <dt className="text-xs text-ink-subtle">WhatsApp name</dt>
          <dd className="truncate font-medium">{lead.profileName ?? "Not shared"}</dd>
        </div>
        <div className="col-span-2">
          <dt className="text-xs text-ink-subtle">Asked about</dt>
          <dd className="font-medium">{lead.interests.length ? lead.interests.join(", ") : "No course yet"}</dd>
        </div>
        <div>
          <dt className="text-xs text-ink-subtle">First contact</dt>
          <dd className="font-medium" title={formatFull(lead.firstContactAt)}>
            {formatRelativeShort(lead.firstContactAt)}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-ink-subtle">Last message</dt>
          <dd className="font-medium">{lead.lastMessageAt ? formatRelativeShort(lead.lastMessageAt) : "None"}</dd>
        </div>
      </dl>

      {staleRemote && dirty ? (
        <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-warning-soft px-3 py-2 text-sm text-warning">
          <span>Someone else updated this lead while you were editing.</span>
          <Button size="sm" variant="ghost" onClick={loadLatest} icon={<RefreshCw className="size-4" aria-hidden />}>
            Load latest
          </Button>
        </div>
      ) : null}

      <fieldset disabled={!canEdit || saving} className="space-y-4">
        <legend className="sr-only">Edit lead</legend>

        <Field id={ids.name} label="Name" error={errors.name} hint={hints.name}>
          <input
            id={ids.name}
            value={draft.name}
            onChange={(event) => update("name", event.target.value)}
            placeholder={lead.profileName ?? formatPhone(lead.phone) ?? ""}
            autoComplete="off"
            aria-invalid={errors.name ? true : undefined}
            aria-describedby={fieldDescribedBy(ids.name, { error: errors.name, hint: hints.name })}
            className={inputClass}
          />
        </Field>

        <Field id={ids.status} label="Status" error={errors.status} hint={hints.status}>
          <select
            id={ids.status}
            value={draft.status}
            onChange={(event) => update("status", event.target.value as LeadStatus)}
            aria-describedby={fieldDescribedBy(ids.status, { error: errors.status, hint: hints.status })}
            className={cn(inputClass, "cursor-pointer")}
          >
            {LEAD_STATUSES.map((status) => (
              <option key={status} value={status}>
                {LEAD_STATUS_LABEL[status]}
              </option>
            ))}
          </select>
        </Field>
        {lead.statusSetAt && (lead.statusSetBy || lead.statusSetByAutomation) ? (
          <p className="-mt-2 text-xs text-ink-subtle">
            {lead.statusSetByAutomation
              ? "Set automatically"
              : `Status set by ${lead.statusSetBy!.id === currentUserId ? "you" : lead.statusSetBy!.name}`}{" "}
            ·{" "}
            <time dateTime={lead.statusSetAt} title={formatFull(lead.statusSetAt)}>
              {formatRelativeShort(lead.statusSetAt)}
            </time>
          </p>
        ) : null}

        <Field
          id={ids.assignee}
          label={followUpRequired ? "Owner (required)" : "Owner"}
          error={errors.assigneeId}
        >
          <select
            id={ids.assignee}
            value={draft.assigneeId}
            onChange={(event) => update("assigneeId", event.target.value)}
            aria-invalid={errors.assigneeId ? true : undefined}
            aria-required={followUpRequired || undefined}
            aria-describedby={fieldDescribedBy(ids.assignee, { error: errors.assigneeId })}
            className={cn(inputClass, "cursor-pointer")}
          >
            <option value="">Unassigned</option>
            {members?.map((member) => (
              <option key={member.id} value={member.id}>
                {member.id === currentUserId ? `${member.name} (you)` : member.name}
              </option>
            ))}
          </select>
        </Field>

        <Field
          id={ids.due}
          label={followUpRequired ? "Follow-up due (required)" : "Follow-up due"}
          error={errors.followUpDueAt}
          hint={hints.due}
        >
          <input
            id={ids.due}
            type="datetime-local"
            value={draft.followUpDueAt}
            onChange={(event) => update("followUpDueAt", event.target.value)}
            aria-invalid={errors.followUpDueAt ? true : undefined}
            aria-required={followUpRequired || undefined}
            aria-describedby={fieldDescribedBy(ids.due, { error: errors.followUpDueAt, hint: hints.due })}
            className={inputClass}
          />
        </Field>
        {canEdit && !isOutcomeStatus(draft.status) ? (
          <div role="group" aria-label="Quick follow-up dates" className="-mt-2 flex flex-wrap gap-1.5">
            {presets.map((preset) => {
              const value = toDateTimeLocalValue(preset.date.toISOString());
              return (
                <button
                  key={preset.key}
                  type="button"
                  onClick={() => update("followUpDueAt", value)}
                  aria-pressed={draft.followUpDueAt === value}
                  title={formatFull(preset.date.toISOString())}
                  className={cn(
                    "h-8 rounded-full px-3 text-xs font-medium transition-colors",
                    draft.followUpDueAt === value
                      ? "bg-ink text-canvas"
                      : "bg-surface-3 text-ink-muted hover:bg-line-strong hover:text-ink",
                  )}
                >
                  {preset.label}
                </button>
              );
            })}
            {draft.followUpDueAt ? (
              <button
                type="button"
                onClick={() => update("followUpDueAt", "")}
                className="h-8 rounded-full px-3 text-xs font-medium text-ink-muted transition-colors hover:bg-surface-3 hover:text-ink"
              >
                Clear
              </button>
            ) : null}
          </div>
        ) : null}

        <Field id={ids.source} label="Source" error={errors.source} hint={hints.source}>
          <input
            id={ids.source}
            value={draft.source}
            onChange={(event) => update("source", event.target.value)}
            placeholder="Unknown"
            autoComplete="off"
            aria-invalid={errors.source ? true : undefined}
            aria-describedby={fieldDescribedBy(ids.source, { error: errors.source, hint: hints.source })}
            className={inputClass}
          />
        </Field>

        <Field
          id={ids.notes}
          label="Notes"
          error={errors.notes}
          hint={hints.notes}
        >
          <textarea
            id={ids.notes}
            value={draft.notes}
            onChange={(event) => update("notes", event.target.value)}
            rows={4}
            placeholder="Context for your team, e.g. what the customer wants next."
            aria-invalid={errors.notes ? true : undefined}
            aria-describedby={fieldDescribedBy(ids.notes, { error: errors.notes, hint: hints.notes })}
            className={cn(inputClass, "resize-y")}
          />
        </Field>
      </fieldset>

      {formError ? (
        <p role="alert" className="rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger-text">
          {formError}
        </p>
      ) : null}

      {onDelete ? (
        <section aria-label="Delete lead" className="space-y-2 rounded-2xl border border-danger/20 p-4">
          <p className="text-sm font-medium">Delete this lead</p>
          <p className="text-xs text-ink-muted">
            Removes the lead, this conversation and all its messages, for example when the customer asks you to.
          </p>
          {deleteError ? (
            <p role="alert" className="text-xs text-danger-text">
              {deleteError}
            </p>
          ) : null}
          <Button
            variant="outline-danger"
            size="sm"
            onClick={() => setConfirmDelete(true)}
            disabled={deleting}
            icon={<Trash2 className="size-4" aria-hidden />}
          >
            Delete lead
          </Button>
          <ConfirmDialog
            open={confirmDelete}
            tone="danger"
            title="Delete this lead and its messages?"
            description="The lead, the conversation and every message are deleted for everyone in this workspace. This can't be undone. An audit entry records that a deletion happened, without any message content."
            confirmLabel="Delete permanently"
            loading={deleting}
            onCancel={() => setConfirmDelete(false)}
            onConfirm={async () => {
              setDeleteError(null);
              try {
                await onDelete();
                setConfirmDelete(false);
              } catch (error) {
                setConfirmDelete(false);
                setDeleteError(describeError(error));
              }
            }}
          />
        </section>
      ) : null}

      {!canEdit ? (
        <p className="text-sm text-ink-muted">You can view this lead but not edit it.</p>
      ) : dirty ? (
        // Sticks to the bottom of the scrolling details column, so Save is always in reach.
        <div className="sticky bottom-0 -mx-4 -mb-4 flex items-center gap-2 border-t border-line bg-surface-2/95 px-4 py-3 backdrop-blur sm:-mx-5 sm:-mb-5 sm:px-5">
          <p className="min-w-0 flex-1 text-sm text-ink-muted">Unsaved changes</p>
          <Button variant="ghost" size="sm" onClick={loadLatest} disabled={saving}>
            Discard
          </Button>
          <Button type="submit" variant="primary" size="sm" loading={saving}>
            Save
          </Button>
        </div>
      ) : (
        <p role="status" className="min-h-5 text-sm">
          {savedAt ? (
            <span className="inline-flex items-center gap-1 text-lime-text">
              <Check className="size-4" aria-hidden />
              Saved
            </span>
          ) : null}
        </p>
      )}
    </form>
  );
}
