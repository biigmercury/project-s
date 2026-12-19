"use client";

import { useId, useState, type FormEvent } from "react";
import { AlertTriangle, Check, Copy, Eye, KeyRound, Plus, RefreshCw, Smartphone, Trash2, Wifi, WifiOff } from "lucide-react";
import type { UpdateSettingsInput } from "@/lib/api/contract";
import { describeError, isApiError } from "@/lib/api/errors";
import type { BusinessSettings, OpeningHours, Weekday } from "@/lib/api/types";
import { MAX_SETTINGS_MESSAGE_LENGTH } from "@/lib/domain/limits";
import { formatPhone, formatRelativeShort } from "@/lib/format";
import { cn } from "@/lib/cn";
import { useWorkspace } from "@/lib/session/session-context";
import { useSettings, useUpdateSettings, useWhatsApp, useWhatsAppAction, useWhatsAppPair } from "@/features/settings/use-settings";
import { Button } from "@/components/ui/button";
import { ChipsInput } from "@/components/ui/chips-input";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Field, inputClass } from "@/components/ui/field";
import { SectionCard } from "@/components/ui/section-card";
import { SettingsTabs } from "@/components/settings/settings-tabs";
import { ChatSyncCard } from "@/components/sync/chat-sync-card";
import { NumbersCard } from "@/components/sync/numbers-card";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/ui/states";
import { Switch } from "@/components/ui/switch";
import { SuccessCheck } from "@/components/ui/motion";

export function SettingsView() {
  const { can } = useWorkspace();
  const settings = useSettings();
  // Kept here: the form remounts when the saved settings come back (new updatedAt).
  const [savedVersion, setSavedVersion] = useState<string | null>(null);

  return (
    <div className="reveal-children mx-auto max-w-3xl space-y-6">
      <div className="space-y-1">
        <h1 className="font-display text-2xl font-medium tracking-tight md:text-[1.75rem]">Settings</h1>
        <p className="text-sm text-ink-muted">Your WhatsApp connection and how auto-reply behaves.</p>
      </div>
      <SettingsTabs />

      {!can("settings:edit") ? (
        <p role="status" className="flex items-center gap-2 rounded-2xl bg-surface-3 px-4 py-3 text-sm text-ink-muted">
          <Eye className="size-4 shrink-0" aria-hidden />
          You can view these settings. Only the owner can change them.
        </p>
      ) : null}

      <WhatsAppSection canManage={can("connection:manage")} />
      <NumbersCard canManage={can("connection:manage")} />
      <ChatSyncCard canManage={can("connection:manage")} />

      {settings.isPending ? (
        <div role="status" className="space-y-4">
          <span className="sr-only">Loading settings…</span>
          <Skeleton className="h-48 w-full rounded-card" />
          <Skeleton className="h-64 w-full rounded-card" />
        </div>
      ) : settings.isError ? (
        <ErrorState title="Couldn't load settings" error={settings.error} onRetry={() => void settings.refetch()} retrying={settings.isRefetching} />
      ) : (
        <AutomationForm
          key={settings.data.updatedAt}
          settings={settings.data}
          canEdit={can("settings:edit")}
          justSaved={savedVersion === settings.data.updatedAt}
          onSaved={setSavedVersion}
        />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// WhatsApp connection (FR-04)
// ---------------------------------------------------------------------------

function WhatsAppSection({ canManage }: { canManage: boolean }) {
  const wa = useWhatsApp();
  const action = useWhatsAppAction();
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);
  // Linking by phone number instead of a QR, for people who only have one phone.
  const [codeMode, setCodeMode] = useState(false);
  const c = wa.data;

  const status = !c
    ? null
    : c.status === "CONNECTED"
      ? { icon: <Wifi className="size-4" aria-hidden />, label: "Connected", tone: "bg-lime-soft text-lime-text" }
      : c.status === "WAITING_QR"
        ? { icon: <Smartphone className="size-4" aria-hidden />, label: codeMode ? "Enter the link code" : "Scan the QR code", tone: "bg-warning-soft text-warning" }
        : c.status === "CONNECTING"
          ? { icon: <RefreshCw className="size-4 animate-spin" aria-hidden />, label: <span className="shimmer-text">Connecting…</span>, tone: "bg-surface-3 text-ink-muted" }
          : { icon: <WifiOff className="size-4" aria-hidden />, label: "Not connected", tone: "bg-danger-soft text-danger-text" };

  return (
    <SectionCard
      id="whatsapp"
      title="WhatsApp connection"
      description="Use a test or secondary number only: this pilot connection runs through WhatsApp Web (Baileys), not the official Cloud API."
      action={status ? <span className={cn("inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium whitespace-nowrap", status.tone)}>{status.icon}{status.label}</span> : null}
    >
      {wa.isPending ? (
        <Skeleton className="h-20 w-full rounded-2xl" />
      ) : wa.isError ? (
        <p role="alert" className="text-sm text-danger-text">
          {describeError(wa.error)}
        </p>
      ) : c ? (
        <div className="space-y-4">
          {c.status === "CONNECTED" ? (
            <p className="text-sm">
              Linked to <span className="font-medium">{formatPhone(c.phone)}</span>
              {c.connectedAt ? <span className="text-ink-muted"> · since {formatRelativeShort(c.connectedAt)}</span> : null}
            </p>
          ) : null}

          {c.status === "WAITING_QR" && !codeMode ? (
            <div className="space-y-3">
              <div className="flex flex-col items-start gap-4 sm:flex-row">
                {c.qr ? (
                  // Data URL from the backend; refreshes about every 20 seconds.
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={c.qr} alt="WhatsApp pairing QR code" className="size-48 rounded-2xl border border-line bg-white p-2" />
                ) : (
                  <Skeleton className="size-48 rounded-2xl" />
                )}
                <ol className="list-decimal space-y-1 pl-5 text-sm text-ink-muted">
                  <li>Open WhatsApp on the test phone.</li>
                  <li>Go to Settings, then Linked devices, then Link a device.</li>
                  <li>Point the phone at this code. It refreshes by itself.</li>
                </ol>
              </div>
              {canManage ? (
                <Button size="sm" onClick={() => setCodeMode(true)} icon={<KeyRound className="size-4" aria-hidden />}>
                  Can&apos;t scan? Link with phone number
                </Button>
              ) : null}
            </div>
          ) : null}

          {canManage && codeMode && c.status !== "CONNECTED" ? (
            <LinkByCode status={c.status} pairingCode={c.pairingCode ?? null} onBack={() => setCodeMode(false)} />
          ) : null}

          {c.lastError ? (
            <p role="alert" className="flex items-start gap-2 rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger-text">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
              {c.lastError}
            </p>
          ) : null}

          {canManage ? (
            <div className="flex flex-wrap gap-2">
              {c.status === "DISCONNECTED" && !codeMode ? (
                <>
                  <Button variant="primary" size="sm" loading={action.isPending} onClick={() => action.mutate("connect")}>
                    Connect a number
                  </Button>
                  <Button size="sm" onClick={() => setCodeMode(true)} icon={<KeyRound className="size-4" aria-hidden />}>
                    Link with phone number
                  </Button>
                </>
              ) : null}
              {c.status === "CONNECTED" || c.lastError ? (
                <Button size="sm" loading={action.isPending && action.variables === "reconnect"} disabled={action.isPending} onClick={() => action.mutate("reconnect")} icon={<RefreshCw className="size-4" aria-hidden />}>
                  Reconnect
                </Button>
              ) : null}
              {c.status !== "DISCONNECTED" ? (
                <Button variant="outline-danger" size="sm" disabled={action.isPending} onClick={() => setConfirmDisconnect(true)}>
                  Disconnect
                </Button>
              ) : null}
            </div>
          ) : null}
          {action.isError ? (
            <p role="alert" className="text-sm text-danger-text">
              {describeError(action.error)}
            </p>
          ) : null}
        </div>
      ) : null}

      <ConfirmDialog
        open={confirmDisconnect}
        tone="danger"
        title="Disconnect WhatsApp?"
        description="Auto-replies stop and new customer messages won't reach the dashboard until you connect again. Conversations you already have stay."
        confirmLabel="Disconnect"
        loading={action.isPending}
        onCancel={() => setConfirmDisconnect(false)}
        onConfirm={() => action.mutate("disconnect", { onSettled: () => setConfirmDisconnect(false) })}
      />
    </SectionCard>
  );
}

/** Link by phone number: for someone with one phone, who can't scan a QR shown on the same screen. */
function LinkByCode({ status, pairingCode, onBack }: { status: string; pairingCode: string | null; onBack: () => void }) {
  const pair = useWhatsAppPair();
  const [phone, setPhone] = useState("");
  const [copied, setCopied] = useState(false);
  const id = useId();
  const requesting = pair.isPending || (pair.isSuccess && status === "CONNECTING");

  async function copyCode() {
    if (!pairingCode) return;
    try {
      await navigator.clipboard.writeText(pairingCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* clipboard blocked: the code is still on screen to type */
    }
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    if (phone.trim()) pair.mutate(phone.trim());
  }

  return (
    <div className="space-y-4 rounded-2xl border border-line bg-surface-2 p-4">
      {pairingCode ? (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-3">
            <p className="font-mono text-3xl font-semibold tracking-[0.25em]" aria-label={`Link code ${pairingCode.split("").join(" ")}`}>
              {pairingCode.slice(0, 4)}-{pairingCode.slice(4)}
            </p>
            <Button size="sm" onClick={() => void copyCode()} icon={copied ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}>
              {copied ? "Copied" : "Copy code"}
            </Button>
          </div>
          <ol className="list-decimal space-y-1 pl-5 text-sm text-ink-muted">
            <li>Open WhatsApp on the phone with this number.</li>
            <li>Go to Settings, then Linked devices, then Link a device.</li>
            <li>Tap &ldquo;Link with phone number instead&rdquo; and type this code.</li>
          </ol>
          <p className="text-xs text-ink-subtle">The code works for about 2 minutes.</p>
          {phone.trim() ? (
            <Button size="sm" loading={pair.isPending} onClick={() => pair.mutate(phone.trim())} icon={<RefreshCw className="size-4" aria-hidden />}>
              Get a new code
            </Button>
          ) : null}
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-3">
          <Field id={`${id}-phone`} label="WhatsApp number" hint="With the country code, like +234 801 234 5678." error={pair.isError ? describeError(pair.error) : undefined}>
            <input
              id={`${id}-phone`}
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              className={inputClass}
              placeholder="+234 801 234 5678"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              aria-invalid={pair.isError || undefined}
            />
          </Field>
          {requesting ? (
            <p role="status" className="flex items-center gap-2 text-sm text-ink-muted">
              <RefreshCw className="size-4 animate-spin" aria-hidden />
              Getting your code…
            </p>
          ) : null}
          <Button type="submit" variant="primary" size="sm" loading={pair.isPending} disabled={!phone.trim() || requesting}>
            {pair.isSuccess ? "Try again" : "Get link code"}
          </Button>
        </form>
      )}
      <Button size="sm" onClick={onBack}>
        Scan a QR instead
      </Button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Auto-reply settings (PATCH /settings, owner only)
// ---------------------------------------------------------------------------

const DAYS: { key: Weekday; label: string }[] = [
  { key: "mon", label: "Monday" },
  { key: "tue", label: "Tuesday" },
  { key: "wed", label: "Wednesday" },
  { key: "thu", label: "Thursday" },
  { key: "fri", label: "Friday" },
  { key: "sat", label: "Saturday" },
  { key: "sun", label: "Sunday" },
];

const TIMEZONES = ["Africa/Lagos", "Africa/Accra", "Africa/Nairobi", "Africa/Johannesburg", "Europe/London", "UTC"];

type Draft = Omit<BusinessSettings, "businessId" | "updatedAt">;

function draftFrom(s: BusinessSettings): Draft {
  const { businessId: _b, updatedAt: _u, ...rest } = s;
  void _b;
  void _u;
  return structuredClone(rest);
}

/** Only the fields that changed, so two owners editing different sections don't overwrite each other. */
function changesOf(draft: Draft, base: Draft): UpdateSettingsInput {
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(draft) as (keyof Draft)[]) {
    if (JSON.stringify(draft[key]) !== JSON.stringify(base[key])) out[key] = draft[key];
  }
  return out as UpdateSettingsInput;
}

function validate(d: Draft): Record<string, string> {
  const e: Record<string, string> = {};
  const intIn = (key: keyof Draft, v: number, min: number, max: number) => {
    if (!Number.isInteger(v) || v < min || v > max) e[key] = `Use a whole number from ${min} to ${max}.`;
  };
  intIn("replyCooldownMinutes", d.replyCooldownMinutes, 0, 7 * 24 * 60);
  intIn("groupingDelaySeconds", d.groupingDelaySeconds, 0, 60);
  intIn("maxRepliesPerMessage", d.maxRepliesPerMessage, 1, 5);
  intIn("messageRetentionDays", d.messageRetentionDays, 7, 3650);
  if (!d.afterHoursMessage.trim()) e.afterHoursMessage = "Write the after-hours message.";
  else if (d.afterHoursMessage.length > MAX_SETTINGS_MESSAGE_LENGTH) e.afterHoursMessage = "Too long.";
  for (const { key, label } of DAYS) {
    const h = d.businessHours[key];
    if (h && h.open === h.close) e[`businessHours.${key}`] = `${label}: opening and closing times must differ.`;
  }
  d.sourceRules.forEach((r, i) => {
    if (!r.phrase.trim() || !r.source.trim()) e[`sourceRules.${i}`] = "Fill in both the phrase and the source, or remove the row.";
  });
  return e;
}

function AutomationForm({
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
  const ids = { cooldown: useId(), grouping: useId(), maxReplies: useId(), retention: useId(), tz: useId(), after: useId() };
  const update = useUpdateSettings();
  const base = draftFrom(settings);
  const [draft, setDraft] = useState<Draft>(base);
  const [submitted, setSubmitted] = useState(false);
  const changes = changesOf(draft, base);
  const dirty = Object.keys(changes).length > 0;
  const errors = submitted ? validate(draft) : {};

  function patch(next: Partial<Draft>) {
    setDraft((d) => ({ ...d, ...next }));
  }

  function setDay(day: Weekday, hours: OpeningHours | null) {
    patch({ businessHours: { ...draft.businessHours, [day]: hours } });
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    setSubmitted(true);
    if (!dirty || Object.keys(validate(draft)).length) return;
    update.mutate(changes, { onSuccess: (saved) => onSaved(saved.updatedAt) });
  }

  const numberField = (id: string, key: "replyCooldownMinutes" | "groupingDelaySeconds" | "maxRepliesPerMessage" | "messageRetentionDays", label: string, hint: string, min: number, max: number) => (
    <Field id={id} label={label} hint={hint} error={errors[key]}>
      <input
        id={id}
        type="number"
        min={min}
        max={max}
        step={1}
        value={draft[key]}
        onChange={(e) => patch({ [key]: Number(e.target.value) } as Partial<Draft>)}
        aria-invalid={errors[key] ? true : undefined}
        className={cn(inputClass, "w-36")}
      />
    </Field>
  );

  return (
    <form onSubmit={submit} noValidate className="space-y-5">
      <fieldset disabled={!canEdit || update.isPending} className="space-y-5">
        <legend className="sr-only">Auto-reply settings</legend>

        <SectionCard title="Auto-reply">
          <Switch
            checked={draft.autoReplyEnabled}
            onChange={(autoReplyEnabled) => patch({ autoReplyEnabled })}
            label={draft.autoReplyEnabled ? "Auto-reply is on" : "Auto-reply is off"}
            description="When off, no automatic replies, menus or hand-off messages are sent. Messages still arrive in the dashboard."
          />
          <div className="grid gap-4 sm:grid-cols-3">
            {numberField(ids.cooldown, "replyCooldownMinutes", "Cooldown (minutes)", "The same reply isn't sent to the same customer again within this time.", 0, 7 * 24 * 60)}
            {numberField(ids.grouping, "groupingDelaySeconds", "Wait for more (seconds)", "Messages sent within this time are checked together as one inquiry.", 0, 60)}
            {numberField(ids.maxReplies, "maxRepliesPerMessage", "Replies per message", "Most replies sent when one message asks about several courses.", 1, 5)}
          </div>
        </SectionCard>

        <SectionCard title="Keywords for special cases" description="Whole words or phrases, any case.">
          <ChipsInput
            label="Hand to a person"
            values={draft.handoffKeywords}
            onChange={(handoffKeywords) => patch({ handoffKeywords })}
            maxItems={100}
            hint="Sends the hand-off message, pauses auto-reply and alerts your team."
          />
          <ChipsInput
            label="Opt out"
            values={draft.optOutKeywords}
            onChange={(optOutKeywords) => patch({ optOutKeywords })}
            maxItems={20}
            hint="Only when the whole message is one of these (so “bus stop” doesn't opt anyone out). Marks the lead Opted-out and stops automated replies."
          />
          <ChipsInput
            label="Greetings"
            values={draft.greetingKeywords}
            onChange={(greetingKeywords) => patch({ greetingKeywords })}
            maxItems={50}
            hint="A message that's only a greeting gets the welcome menu once, then nothing."
          />
        </SectionCard>

        <SectionCard title="Business hours">
          <Switch
            checked={draft.businessHoursEnabled}
            onChange={(businessHoursEnabled) => patch({ businessHoursEnabled })}
            label="Use business hours"
            description="Outside these hours, customers get the after-hours message."
          />
          {draft.businessHoursEnabled ? (
            <div className="space-y-4">
              <Field id={ids.tz} label="Time zone">
                <select id={ids.tz} value={draft.timezone} onChange={(e) => patch({ timezone: e.target.value })} className={cn(inputClass, "w-60 cursor-pointer")}>
                  {[...new Set([draft.timezone, ...TIMEZONES])].map((tz) => (
                    <option key={tz} value={tz}>
                      {tz.replace("_", " ")}
                    </option>
                  ))}
                </select>
              </Field>
              <ul className="space-y-2">
                {DAYS.map(({ key, label }) => {
                  const hours = draft.businessHours[key] ?? null;
                  return (
                    <li key={key} className="flex flex-wrap items-center gap-3">
                      <label className="flex w-36 items-center gap-2 text-sm">
                        <input
                          type="checkbox"
                          checked={hours !== null}
                          onChange={(e) => setDay(key, e.target.checked ? { open: "09:00", close: "17:00" } : null)}
                          className="size-4 accent-[var(--color-ink)]"
                        />
                        {label}
                      </label>
                      {hours ? (
                        <span className="flex items-center gap-2 text-sm">
                          <input
                            type="time"
                            aria-label={`${label} opens`}
                            value={hours.open}
                            onChange={(e) => setDay(key, { ...hours, open: e.target.value })}
                            className={cn(inputClass, "w-32")}
                          />
                          to
                          <input
                            type="time"
                            aria-label={`${label} closes`}
                            value={hours.close}
                            onChange={(e) => setDay(key, { ...hours, close: e.target.value })}
                            className={cn(inputClass, "w-32")}
                          />
                        </span>
                      ) : (
                        <span className="text-sm text-ink-subtle">Closed</span>
                      )}
                      {errors[`businessHours.${key}`] ? <span className="text-xs text-danger-text">{errors[`businessHours.${key}`]}</span> : null}
                    </li>
                  );
                })}
              </ul>
              <div role="radiogroup" aria-label="After hours" className="grid gap-2 sm:grid-cols-2">
                {[
                  { value: "REPLIES_CONTINUE" as const, title: "Keep sending course replies", detail: "Only hand-offs get the after-hours message." },
                  { value: "AWAY_ONLY" as const, title: "Only the after-hours message", detail: "Sent once per cooldown; no course replies." },
                ].map((option) => (
                  <label
                    key={option.value}
                    className={cn(
                      "flex cursor-pointer flex-col gap-1 rounded-2xl border p-3 text-sm transition-colors",
                      draft.afterHoursMode === option.value ? "border-ink bg-lime-soft" : "border-line hover:border-line-strong",
                    )}
                  >
                    <span className="flex items-center gap-2 font-medium">
                      <input
                        type="radio"
                        name="afterHoursMode"
                        checked={draft.afterHoursMode === option.value}
                        onChange={() => patch({ afterHoursMode: option.value })}
                        className="size-4 accent-[var(--color-ink)]"
                      />
                      {option.title}
                    </span>
                    <span className="text-xs text-ink-muted">{option.detail}</span>
                  </label>
                ))}
              </div>
              <Field id={ids.after} label="After-hours message" error={errors.afterHoursMessage}>
                <textarea
                  id={ids.after}
                  rows={2}
                  value={draft.afterHoursMessage}
                  onChange={(e) => patch({ afterHoursMessage: e.target.value })}
                  aria-invalid={errors.afterHoursMessage ? true : undefined}
                  className={cn(inputClass, "resize-y")}
                />
              </Field>
            </div>
          ) : null}
        </SectionCard>

        <SectionCard
          title="Lead sources"
          description="When a new customer's first message contains a phrase, their lead gets that source (e.g. “saw your ad” → Facebook ad)."
          action={
            canEdit ? (
              <Button
                size="sm"
                variant="primary"
                icon={<Plus className="size-4" aria-hidden />}
                disabled={draft.sourceRules.length >= 50}
                onClick={() => patch({ sourceRules: [...draft.sourceRules, { phrase: "", source: "" }] })}
              >
                Add rule
              </Button>
            ) : null
          }
        >
          {draft.sourceRules.length === 0 ? (
            <p className="text-sm text-ink-muted">No rules yet.</p>
          ) : (
            <ul className="space-y-2">
              {draft.sourceRules.map((rule, i) => (
                <li key={i} className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
                    <input
                      aria-label={`Rule ${i + 1} phrase`}
                      value={rule.phrase}
                      maxLength={60}
                      placeholder="Phrase, e.g. instagram"
                      onChange={(e) => patch({ sourceRules: draft.sourceRules.map((r, j) => (j === i ? { ...r, phrase: e.target.value } : r)) })}
                      className={cn(inputClass, "w-full sm:w-auto sm:flex-1")}
                    />
                    <span aria-hidden className="text-ink-subtle">→</span>
                    <input
                      aria-label={`Rule ${i + 1} source`}
                      value={rule.source}
                      maxLength={60}
                      placeholder="Source, e.g. Instagram"
                      onChange={(e) => patch({ sourceRules: draft.sourceRules.map((r, j) => (j === i ? { ...r, source: e.target.value } : r)) })}
                      className={cn(inputClass, "min-w-0 flex-1")}
                    />
                    {canEdit ? (
                      <button
                        type="button"
                        aria-label={`Remove rule ${i + 1}`}
                        onClick={() => patch({ sourceRules: draft.sourceRules.filter((_, j) => j !== i) })}
                        className="rounded-full p-2 text-ink-muted hover:bg-danger-soft hover:text-danger-text"
                      >
                        <Trash2 className="size-4" aria-hidden />
                      </button>
                    ) : null}
                  </div>
                  {errors[`sourceRules.${i}`] ? <p className="text-xs text-danger-text">{errors[`sourceRules.${i}`]}</p> : null}
                </li>
              ))}
            </ul>
          )}
        </SectionCard>

        <SectionCard title="Privacy">
          {numberField(ids.retention, "messageRetentionDays", "Keep message text for (days)", "Older message text is deleted every night. Leads stay. The PRD default is 90 days.", 7, 3650)}
        </SectionCard>
      </fieldset>

      {update.isError ? (
        <p role="alert" className="rounded-xl bg-danger-soft px-4 py-2.5 text-sm text-danger-text">
          {isApiError(update.error) && update.error.field ? `${update.error.field.name}: ${update.error.field.message}` : describeError(update.error)}
        </p>
      ) : null}

      {canEdit && dirty ? (
        // Floats above the phone's bottom bar; always in reach while editing a long form.
        <div className="glass sticky bottom-24 z-10 flex items-center gap-2 rounded-full py-2 pr-2 pl-5 md:bottom-4">
          <p className="min-w-0 flex-1 text-sm text-ink-muted">
            {submitted && Object.keys(errors).length > 0 ? "Fix the highlighted fields to save." : "Unsaved changes"}
          </p>
          <Button variant="ghost" size="sm" onClick={() => setDraft(base)} disabled={update.isPending}>
            Discard
          </Button>
          <Button type="submit" variant="primary" size="sm" loading={update.isPending}>
            Save
          </Button>
        </div>
      ) : justSaved ? (
        <p role="status" className="inline-flex items-center gap-1 text-sm text-lime-text">
          <SuccessCheck />
          Saved. Auto-reply uses the new settings from the next message.
        </p>
      ) : null}
    </form>
  );
}
