"use client";

import { useDeferredValue, useId, useState, type FormEvent } from "react";
import Link from "next/link";
import { FolderPlus, MessageCircle, Pencil, Search, Trash2, Upload, Users } from "lucide-react";
import { describeError, isApiError } from "@/lib/api/errors";
import type { ContactList, OptInStatus } from "@/lib/api/types";
import { formatPhone } from "@/lib/format";
import { cn } from "@/lib/cn";
import { useWorkspace } from "@/lib/session/session-context";
import { useContactLists, useContacts, useCreateList, useDeleteList, useRenameList } from "@/features/contacts/use-contacts";
import { Button } from "@/components/ui/button";
import { ClearInputButton } from "@/components/ui/clear-input-button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Field, fieldDescribedBy, inputClass } from "@/components/ui/field";
import { Modal } from "@/components/ui/modal";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/ui/states";
import { OPT_IN_LABEL, OptInBadge } from "@/components/contacts/opt-in-badge";

/** Contacts and lists (PRD v4): who's in which list and who has opted in. */
export function ContactsView() {
  const { can } = useWorkspace();
  const lists = useContactLists();
  const [listId, setListId] = useState<string | null>(null);
  const [optIn, setOptIn] = useState<OptInStatus | "">("");
  const [search, setSearch] = useState("");
  const deferredSearch = useDeferredValue(search);
  const contacts = useContacts({ listId: listId ?? undefined, optIn: optIn || undefined, search: deferredSearch || undefined });
  const [editing, setEditing] = useState<ContactList | "new" | null>(null);
  const [deleting, setDeleting] = useState<ContactList | null>(null);
  const deleteList = useDeleteList();
  const searchId = useId();
  const optInId = useId();
  const activeList = lists.data?.find((l) => l.id === listId) ?? null;

  return (
    <div className="reveal-children mx-auto max-w-5xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-1">
          <h1 className="font-display text-2xl font-medium tracking-tight md:text-[1.75rem]">Contacts</h1>
          <p className="text-sm text-ink-muted">Everyone who&apos;s messaged you or been imported, grouped into lists for broadcasts.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {can("contacts:lists") ? (
            <Button icon={<FolderPlus className="size-4" aria-hidden />} onClick={() => setEditing("new")}>
              New list
            </Button>
          ) : null}
          {can("contacts:import") ? (
            <Link href="/contacts/import" className="inline-flex h-11 items-center gap-2 rounded-full bg-lime px-4 text-sm font-medium text-on-lime hover:bg-lime-strong">
              <Upload className="size-4" aria-hidden />
              Import contacts
            </Link>
          ) : null}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[260px_minmax(0,1fr)]">
        {/* Lists */}
        <nav aria-label="Contact lists" className="space-y-1">
          <ListButton active={listId === null} onClick={() => setListId(null)} name="All contacts" count={contacts.data && listId === null && !optIn && !deferredSearch ? contacts.data.total : undefined} />
          {lists.isPending ? (
            <Skeleton className="h-24 w-full rounded-2xl" />
          ) : (
            lists.data?.map((l) => (
              <ListButton key={l.id} active={listId === l.id} onClick={() => setListId(l.id)} name={l.name} count={l.contactCount} sub={`${l.optedInCount} opted in`} />
            ))
          )}
        </nav>

        <section className="reveal-children min-w-0 space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[min(100%,14rem)] flex-1">
              <label htmlFor={searchId} className="sr-only">
                Search contacts
              </label>
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-subtle" aria-hidden />
              <input id={searchId} value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Name or phone" className={`${inputClass} pr-10 pl-9`} data-shortcut-search="" aria-keyshortcuts="/" />
              <ClearInputButton inputId={searchId} value={search} onClear={() => setSearch("")} label="Clear contact search" />
            </div>
            <label htmlFor={optInId} className="sr-only">
              Opt-in status
            </label>
            <select id={optInId} value={optIn} onChange={(e) => setOptIn(e.target.value as OptInStatus | "")} className={`${inputClass} w-auto`}>
              <option value="">Any opt-in</option>
              {(Object.keys(OPT_IN_LABEL) as OptInStatus[]).map((s) => (
                <option key={s} value={s}>
                  {OPT_IN_LABEL[s]}
                </option>
              ))}
            </select>
            {activeList && can("contacts:lists") ? (
              <>
                <Button variant="ghost" size="sm" icon={<Pencil className="size-4" aria-hidden />} onClick={() => setEditing(activeList)}>
                  Rename
                </Button>
                <Button variant="ghost" size="sm" icon={<Trash2 className="size-4" aria-hidden />} onClick={() => setDeleting(activeList)}>
                  Delete list
                </Button>
              </>
            ) : null}
          </div>

          {contacts.isPending ? (
            <div role="status" className="space-y-2">
              <span className="sr-only">Loading contacts…</span>
              {Array.from({ length: 5 }, (_, i) => (
                <Skeleton key={i} className="h-14 w-full rounded-2xl" />
              ))}
            </div>
          ) : contacts.isError ? (
            <ErrorState title="Couldn't load contacts" error={contacts.error} onRetry={() => void contacts.refetch()} />
          ) : contacts.data.items.length === 0 ? (
            <EmptyState
              icon={Users}
              title={search || optIn ? "No contacts match" : activeList ? "This list is empty" : "No contacts yet"}
              description={
                search || optIn
                  ? "Try a different search or filter."
                  : activeList
                    ? "Add people to this list when you import a file, or from a lead's details."
                    : "Import a CSV, Excel or vCard file, or contacts appear here when customers message you."
              }
              action={
                search || optIn ? (
                  <Button
                    onClick={() => {
                      setSearch("");
                      setOptIn("");
                    }}
                  >
                    Clear filters
                  </Button>
                ) : can("contacts:import") ? (
                  <Link href="/contacts/import" className="inline-flex h-11 items-center gap-2 rounded-full bg-lime px-4 text-sm font-medium text-on-lime hover:bg-lime-strong">
                    <Upload className="size-4" aria-hidden />
                    Import contacts
                  </Link>
                ) : undefined
              }
            />
          ) : (
            <>
              <p className="text-xs text-ink-subtle">
                {contacts.data.total} {contacts.data.total === 1 ? "contact" : "contacts"}
                {contacts.data.nextCursor ? ` · showing the first ${contacts.data.items.length}` : ""}
              </p>
              <ul className="divide-y divide-line overflow-hidden rounded-card border border-line bg-surface">
                {contacts.data.items.map((c) => (
                  <li key={c.id} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-4 py-3">
                    <div className="min-w-[min(100%,10rem)] flex-1">
                      <p className="truncate text-sm font-medium">{c.name ?? formatPhone(c.phone)}</p>
                      <p className="truncate text-xs text-ink-muted">
                        {c.name ? formatPhone(c.phone) : null}
                        {c.optInSource ? `${c.name ? " · " : ""}${c.optInSource}` : null}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {c.listIds.map((id) => {
                        const l = lists.data?.find((x) => x.id === id);
                        return l ? (
                          <span key={id} className="rounded-full bg-surface-3 px-2 py-0.5 text-[11px] text-ink-muted">
                            {l.name}
                          </span>
                        ) : null;
                      })}
                    </div>
                    <OptInBadge status={c.optIn} />
                    {c.conversationId ? (
                      <Link
                        href={`/conversations/${c.conversationId}`}
                        aria-label={`Open chat with ${c.name ?? c.phone}`}
                        className="flex size-9 items-center justify-center rounded-full text-ink-muted hover:bg-surface-3 hover:text-ink"
                      >
                        <MessageCircle className="size-4" aria-hidden />
                      </Link>
                    ) : (
                      <span className="size-9" aria-hidden />
                    )}
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      </div>

      {editing ? (
        <ListModal list={editing === "new" ? null : editing} onClose={() => setEditing(null)} onCreated={(id) => setListId(id)} />
      ) : null}
      <ConfirmDialog
        open={deleting !== null}
        tone="danger"
        title={`Delete "${deleting?.name}"?`}
        description="The list goes, but the contacts in it stay in All contacts."
        confirmLabel="Delete list"
        loading={deleteList.isPending}
        onCancel={() => setDeleting(null)}
        onConfirm={() =>
          deleting &&
          deleteList.mutate(deleting.id, {
            onSuccess: () => {
              setListId(null);
              setDeleting(null);
            },
          })
        }
      />
    </div>
  );
}

function ListButton({ active, onClick, name, count, sub }: { active: boolean; onClick: () => void; name: string; count?: number; sub?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={active ? "true" : undefined}
      className={cn("flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left transition-colors", active ? "bg-ink text-canvas" : "hover:bg-surface-3/70")}
    >
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium">{name}</span>
        {sub ? <span className={cn("block text-xs", active ? "text-canvas/70" : "text-ink-subtle")}>{sub}</span> : null}
      </span>
      {count !== undefined ? <span className={cn("text-xs tabular-nums", active ? "text-canvas/80" : "text-ink-muted")}>{count}</span> : null}
    </button>
  );
}

function ListModal({ list, onClose, onCreated }: { list: ContactList | null; onClose: () => void; onCreated: (id: string) => void }) {
  const create = useCreateList();
  const rename = useRenameList();
  const mutation = list ? rename : create;
  const [name, setName] = useState(list?.name ?? "");
  const id = useId();
  const fieldError = isApiError(mutation.error) ? mutation.error.field?.message : undefined;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (list) rename.mutate({ id: list.id, name: name.trim() }, { onSuccess: onClose });
    else
      create.mutate(name.trim(), {
        onSuccess: (created) => {
          onCreated(created.id);
          onClose();
        },
      });
  };

  return (
    <Modal
      open
      title={list ? "Rename list" : "New list"}
      description={list ? undefined : "Add contacts to it when you import a file."}
      onClose={onClose}
      busy={mutation.isPending}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={mutation.isPending}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form="list-form" loading={mutation.isPending}>
            {list ? "Save" : "Create list"}
          </Button>
        </>
      }
    >
      <form id="list-form" onSubmit={submit} noValidate>
        <Field id={id} label="List name" error={fieldError}>
          <input
            id={id}
            value={name}
            maxLength={80}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. January webinar sign-ups"
            aria-invalid={fieldError ? true : undefined}
            aria-describedby={fieldDescribedBy(id, { error: fieldError })}
            className={inputClass}
          />
        </Field>
        {mutation.error && !fieldError ? (
          <p role="alert" className="mt-3 text-sm text-danger-text">
            {describeError(mutation.error)}
          </p>
        ) : null}
      </form>
    </Modal>
  );
}
