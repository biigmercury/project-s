"use client";

import { useEffect, useId, useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Phone, Plus } from "lucide-react";
import { describeError, isApiError } from "@/lib/api/errors";
import { formatPhone } from "@/lib/format";
import { cn } from "@/lib/cn";
import { queryKeys } from "@/lib/query-keys";
import { useWorkspace } from "@/lib/session/session-context";
import { useAddNumber, useNumbers } from "@/features/sync/use-sync";
import { useWhatsApp } from "@/features/settings/use-settings";
import { Button } from "@/components/ui/button";
import { Field, fieldDescribedBy, inputClass } from "@/components/ui/field";
import { Modal } from "@/components/ui/modal";
import { SectionCard } from "@/components/ui/section-card";
import { Skeleton } from "@/components/ui/skeleton";

const STATUS: Record<string, { label: string; tone: string }> = {
  CONNECTED: { label: "Connected", tone: "bg-lime-soft text-lime-text" },
  WAITING_QR: { label: "Waiting for QR scan", tone: "bg-warning-soft text-warning" },
  CONNECTING: { label: "Connecting", tone: "bg-surface-3 text-ink-muted" },
  DISCONNECTED: { label: "Not connected", tone: "bg-danger-soft text-danger-text" },
};

// One number per business for now (the server refuses a second). Flip this when multi-number exists.
const MULTI_NUMBER_ENABLED = false;

/** Add account (PRD v4): more than one WhatsApp number for the same business. */
export function NumbersCard({ canManage }: { canManage: boolean }) {
  const numbers = useNumbers();
  const wa = useWhatsApp();
  const queryClient = useQueryClient();
  const { businessId } = useWorkspace();
  const [adding, setAdding] = useState(false);
  // The main number mirrors the WhatsApp connection, which can change out of band
  // (QR scanned on the phone, or unlinked for a sync). Refetch the list whenever the
  // connection status flips, so it doesn't sit on a stale status until a page reload.
  const connectionStatus = wa.data?.status;
  useEffect(() => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.numbers(businessId) });
  }, [connectionStatus, businessId, queryClient]);
  return (
    <SectionCard
      id="numbers"
      title="WhatsApp numbers"
      description={MULTI_NUMBER_ENABLED ? "Run more than one number, like a sales line and a support line, from this business." : "The WhatsApp number this business uses."}
      action={
        canManage && MULTI_NUMBER_ENABLED ? (
          <Button size="sm" icon={<Plus className="size-4" aria-hidden />} onClick={() => setAdding(true)}>
            Add a number
          </Button>
        ) : undefined
      }
    >
      {numbers.data ? (
        <ul className="space-y-2">
          {numbers.data.map((n) => (
            <li key={n.id} className="flex items-start gap-3 rounded-2xl bg-surface-2 px-3 py-3">
              <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-surface-3 text-ink-muted">
                <Phone className="size-4" aria-hidden />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium">{n.label}</p>
                <p className="text-xs text-ink-muted">
                  {n.phone ? formatPhone(n.phone) : "No number linked yet"} · {n.provider === "CLOUD_API" ? "Cloud API" : "WhatsApp Web"}
                </p>
                {/* Status on its own line under the number, so a narrow card doesn't squeeze the text. */}
                <span className={cn("mt-2 inline-flex rounded-full px-3 py-1 text-xs font-medium", STATUS[n.status]?.tone)}>{STATUS[n.status]?.label}</span>
              </div>
            </li>
          ))}
        </ul>
      ) : numbers.isError ? (
        <p role="alert" className="text-sm text-danger-text">
          {describeError(numbers.error)}
        </p>
      ) : (
        <Skeleton className="h-14 w-full rounded-2xl" />
      )}
      {adding ? <AddNumberModal onClose={() => setAdding(false)} /> : null}
    </SectionCard>
  );
}

function AddNumberModal({ onClose }: { onClose: () => void }) {
  const add = useAddNumber();
  const [label, setLabel] = useState("");
  const id = useId();
  const fieldError = isApiError(add.error) ? add.error.field?.message : undefined;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    add.mutate(label.trim(), { onSuccess: onClose });
  };
  return (
    <Modal
      open
      title="Add a WhatsApp number"
      description="After you add it, link the phone by scanning a QR code, the same way as your first number."
      onClose={onClose}
      busy={add.isPending}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={add.isPending}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form="add-number" loading={add.isPending}>
            Add number
          </Button>
        </>
      }
    >
      <form id="add-number" onSubmit={submit} noValidate>
        <Field id={id} label="Name for this number" hint="Your team sees this, e.g. Sales line." error={fieldError}>
          <input
            id={id}
            value={label}
            maxLength={40}
            onChange={(e) => setLabel(e.target.value)}
            aria-invalid={fieldError ? true : undefined}
            aria-describedby={fieldDescribedBy(id, { hint: "x", error: fieldError })}
            className={inputClass}
          />
        </Field>
        {add.error && !fieldError ? (
          <p role="alert" className="mt-3 text-sm text-danger-text">
            {describeError(add.error)}
          </p>
        ) : null}
      </form>
    </Modal>
  );
}
