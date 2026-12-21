"use client";

import { useId, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Building2, ChevronDown, Plus, Smartphone } from "lucide-react";
import { cn } from "@/lib/cn";
import { useNumbers } from "@/features/sync/use-sync";
import { describeError, isApiError } from "@/lib/api/errors";
import { useWorkspace } from "@/lib/session/session-context";
import { useCreateBusiness } from "@/features/auth/use-auth";
import { Button } from "@/components/ui/button";
import { Field, inputClass } from "@/components/ui/field";
import { Modal } from "@/components/ui/modal";

const ADD = "__add__";

/**
 * Lists only workspaces the user is a member of (FR-02), plus "Add a business"
 * (PRD v4 Add account). Switching drops the previous tenant's cached data and
 * returns to the dashboard, so a conversation from the old workspace is never left on screen.
 */
export function WorkspaceSwitcher() {
  const { businessId, roleName, memberships, setActiveBusiness, can } = useWorkspace();
  const router = useRouter();
  const id = useId();
  const [adding, setAdding] = useState(false);

  return (
    <div className="flex min-w-0 items-center gap-2">
      <label htmlFor={id} className="sr-only">
        Business
      </label>
      <div className="relative min-w-0">
        <Building2 className="pointer-events-none absolute top-1/2 left-3 z-10 size-4 -translate-y-1/2 text-ink-muted" aria-hidden />
        <select
          id={id}
          value={businessId}
          onChange={(event) => {
            if (event.target.value === ADD) {
              setAdding(true);
              return;
            }
            setActiveBusiness(event.target.value);
            router.push("/dashboard");
          }}
          className="glass h-10 w-full max-w-[52vw] min-w-0 cursor-pointer appearance-none truncate rounded-full pr-9 pl-9 text-sm pointer-coarse:text-base font-medium text-ink sm:max-w-xs"
        >
          {memberships.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
          <option value={ADD}>+ Add a business</option>
        </select>
        <ChevronDown className="pointer-events-none absolute top-1/2 right-3 z-10 size-4 -translate-y-1/2 text-ink-muted" aria-hidden />
      </div>
      {can("settings:view") ? <NumbersChip /> : null}
      <RoleChip role={roleName} />
      {adding ? (
        <AddBusinessModal
          onClose={() => setAdding(false)}
          onCreated={(newId) => {
            setAdding(false);
            setActiveBusiness(newId);
            router.push("/onboarding");
          }}
        />
      ) : null}
    </div>
  );
}

/** This business's WhatsApp numbers at a glance: count, plus red if any is disconnected. */
function NumbersChip() {
  const numbers = useNumbers();
  const list = numbers.data;
  if (!list?.length) return null;
  const down = list.filter((n) => n.status !== "CONNECTED");
  const summary = list.map((n) => `${n.label}${n.phone ? ` (${n.phone})` : ""}: ${n.status === "CONNECTED" ? "connected" : "not connected"}`).join("\n");
  return (
    <Link
      href="/settings#numbers"
      title={summary}
      className="hidden h-8 shrink-0 items-center gap-1.5 rounded-full bg-surface-3 px-2.5 text-xs font-medium text-ink-muted hover:text-ink sm:inline-flex"
    >
      <Smartphone className="size-3.5" aria-hidden />
      {list.length} {list.length === 1 ? "number" : "numbers"}
      <span aria-hidden className={cn("size-2 rounded-full", down.length ? "bg-danger" : "bg-lime")} />
      <span className="sr-only">{down.length ? `, ${down.length} not connected` : ", all connected"}</span>
    </Link>
  );
}

function RoleChip({ role }: { role: string }) {
  return (
    <span className="hidden shrink-0 rounded-full bg-surface-3 px-2.5 py-1 text-xs font-medium text-ink-muted sm:inline">
      <span className="sr-only">Your role: </span>
      {role}
    </span>
  );
}

export function AddBusinessModal({ onClose, onCreated }: { onClose: () => void; onCreated: (id: string) => void }) {
  const create = useCreateBusiness();
  const [name, setName] = useState("");
  const id = useId();
  const fieldError = isApiError(create.error) ? create.error.field?.message : undefined;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim()) return;
    create.mutate(name.trim(), { onSuccess: (m) => onCreated(m.id) });
  };
  return (
    <Modal
      open
      title="Add a business"
      description="A separate business with its own WhatsApp number, leads and team. You'll be its owner."
      onClose={onClose}
      busy={create.isPending}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={create.isPending}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form="add-business" loading={create.isPending} disabled={!name.trim()} icon={<Plus className="size-4" aria-hidden />}>
            Add business
          </Button>
        </>
      }
    >
      <form id="add-business" onSubmit={submit} noValidate>
        <Field id={id} label="Business name" error={fieldError}>
          <input id={id} value={name} maxLength={80} onChange={(e) => setName(e.target.value)} className={inputClass} />
        </Field>
        {create.error && !fieldError ? (
          <p role="alert" className="mt-3 text-sm text-danger-text">
            {describeError(create.error)}
          </p>
        ) : null}
      </form>
    </Modal>
  );
}
