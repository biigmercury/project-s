"use client";

import { useId, useRef, useState, type DragEvent } from "react";
import Link from "next/link";
import { ArrowLeft, CheckCircle2, FileSpreadsheet, Upload } from "lucide-react";
import { describeError } from "@/lib/api/errors";
import type { ImportPreview } from "@/lib/api/types";
import { formatPhone } from "@/lib/format";
import { cn } from "@/lib/cn";
import { useConfirmImport, useContactLists, usePreviewImport } from "@/features/contacts/use-contacts";
import { Button } from "@/components/ui/button";
import { Field, inputClass } from "@/components/ui/field";
import { SectionCard } from "@/components/ui/section-card";

// The backend reads .csv, .xlsx and .vcf (not the old .xls format).
const ACCEPT = ".csv,.xlsx,.vcf,text/csv,text/vcard,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

/**
 * Contact import (PRD v4): choose a file → preview what will happen (new,
 * duplicates, not valid) → pick a list → confirm. Nothing is saved before confirm.
 */
export function ImportView() {
  const preview = usePreviewImport();
  const confirm = useConfirmImport();
  const lists = useContactLists();
  const fileRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [target, setTarget] = useState<"none" | "existing" | "new">("new");
  const [listId, setListId] = useState("");
  const [newListName, setNewListName] = useState("");
  const [messagedFirst, setMessagedFirst] = useState(false);
  const ids = { file: useId(), list: useId(), newList: useId(), consent: useId() };

  const choose = (file: File | undefined) => {
    if (!file) return;
    confirm.reset();
    preview.mutate(file, { onSuccess: (p) => setNewListName(p.fileName.replace(/\.[^.]+$/, "")) });
  };

  const onDrop = (event: DragEvent) => {
    event.preventDefault();
    setDragging(false);
    choose(event.dataTransfer.files[0]);
  };

  if (confirm.isSuccess) {
    const r = confirm.data;
    return (
      <div className="mx-auto max-w-2xl space-y-6">
        <SectionCard title="Import finished">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="mt-0.5 size-6 shrink-0 text-lime-text" aria-hidden />
            <p className="text-sm">
              {r.added} new {r.added === 1 ? "contact" : "contacts"} added
              {r.updated ? `, ${r.updated} already there` : ""}
              {r.skipped ? `, ${r.skipped} skipped` : ""}.
              {!messagedFirst ? " They're marked No opt-in, so broadcasts and follow-ups skip them until they message you." : ""}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link href="/contacts" className="inline-flex h-11 items-center rounded-full bg-lime px-4 text-sm font-medium text-on-lime hover:bg-lime-strong">
              See contacts
            </Link>
            <Button
              onClick={() => {
                confirm.reset();
                preview.reset();
              }}
            >
              Import another file
            </Button>
          </div>
        </SectionCard>
      </div>
    );
  }

  const p: ImportPreview | undefined = preview.data;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="space-y-1">
        <Link href="/contacts" className="inline-flex items-center gap-1.5 text-sm font-medium text-ink-muted hover:text-ink">
          <ArrowLeft className="size-4" aria-hidden />
          Contacts
        </Link>
        <h1 className="font-display text-2xl font-medium tracking-tight md:text-[1.75rem]">Import contacts</h1>
        <p className="text-sm text-ink-muted">CSV, Excel (.xlsx) or vCard (.vcf) files up to 5 MB. You&apos;ll see a preview before anything is saved.</p>
      </div>

      <SectionCard title="1. Choose a file" description="For CSV and Excel, include a column called Phone, and Name if you have it.">
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
          className={cn(
            "flex flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed px-4 py-10 text-center transition-colors",
            dragging ? "border-lime-strong bg-lime-soft/40" : "border-line",
          )}
        >
          <FileSpreadsheet className="size-8 text-ink-subtle" aria-hidden />
          <p className="text-sm text-ink-muted">{p ? `${p.fileName} · ${p.total} rows` : "Drag a file here, or"}</p>
          <label htmlFor={ids.file} className="sr-only">
            Contacts file
          </label>
          <input id={ids.file} ref={fileRef} type="file" accept={ACCEPT} className="sr-only" onChange={(e) => choose(e.target.files?.[0])} />
          <Button icon={<Upload className="size-4" aria-hidden />} loading={preview.isPending} onClick={() => fileRef.current?.click()}>
            {p ? "Choose another file" : "Choose a file"}
          </Button>
        </div>
        {preview.error ? (
          <p role="alert" className="text-sm text-danger-text">
            {describeError(preview.error)}
          </p>
        ) : null}
      </SectionCard>

      {p ? (
        <>
          <SectionCard title="2. Check the preview" description="Duplicates are numbers you already have; they're added to the list but not created again.">
            <div className="grid grid-cols-3 gap-3">
              <Count label="New" value={p.new} tone="good" />
              <Count label="Already there" value={p.duplicates} />
              <Count label="Not valid" value={p.invalid} tone={p.invalid ? "bad" : undefined} />
            </div>
            <div className="scrollbar-thin overflow-x-auto rounded-2xl border border-line">
              <table className="w-full text-left text-sm">
                <thead className="bg-surface-2 text-xs text-ink-muted">
                  <tr>
                    <th scope="col" className="px-3 py-2 font-medium">
                      Name
                    </th>
                    <th scope="col" className="px-3 py-2 font-medium">
                      Phone
                    </th>
                    <th scope="col" className="px-3 py-2 font-medium">
                      Result
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {p.sample.map((row, i) => (
                    <tr key={i}>
                      <td className="px-3 py-2">{row.name ?? <span className="text-ink-subtle">No name</span>}</td>
                      <td className="px-3 py-2 tabular-nums">{row.status === "INVALID" ? row.phone || "—" : formatPhone(row.phone)}</td>
                      <td className="px-3 py-2 text-xs">
                        {row.status === "NEW" ? (
                          <span className="text-lime-text">New</span>
                        ) : row.status === "DUPLICATE" ? (
                          <span className="text-ink-muted">Already there</span>
                        ) : (
                          <span className="text-danger-text">{row.reason ?? "Not valid"}</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {p.total > p.sample.length ? <p className="text-xs text-ink-subtle">Showing the first {p.sample.length} of {p.total} rows.</p> : null}
          </SectionCard>

          <SectionCard title="3. Add them to a list">
            <div className="space-y-3" role="radiogroup" aria-label="List">
              {(
                [
                  ["new", "Create a new list"],
                  ["existing", "Add to an existing list"],
                  ["none", "Don't add to a list"],
                ] as const
              ).map(([value, label]) => (
                <label key={value} className="flex cursor-pointer items-center gap-2.5 text-sm">
                  <input type="radio" name="target" checked={target === value} onChange={() => setTarget(value)} className="size-4 accent-[var(--color-lime-strong)]" />
                  {label}
                </label>
              ))}
              {target === "new" ? (
                <Field id={ids.newList} label="New list name">
                  <input id={ids.newList} value={newListName} maxLength={80} onChange={(e) => setNewListName(e.target.value)} className={inputClass} />
                </Field>
              ) : null}
              {target === "existing" ? (
                <Field id={ids.list} label="List">
                  <select id={ids.list} value={listId} onChange={(e) => setListId(e.target.value)} className={inputClass}>
                    <option value="">Choose a list</option>
                    {lists.data?.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.name}
                      </option>
                    ))}
                  </select>
                </Field>
              ) : null}
            </div>
          </SectionCard>

          <SectionCard title="4. Opt-in">
            <label htmlFor={ids.consent} className="flex cursor-pointer items-start gap-3 text-sm">
              <input
                id={ids.consent}
                type="checkbox"
                checked={messagedFirst}
                onChange={(e) => setMessagedFirst(e.target.checked)}
                className="mt-0.5 size-4 shrink-0 accent-[var(--color-lime-strong)]"
              />
              <span>
                <span className="font-medium">Every contact in this file messaged you first or agreed to hear from you</span>
                <span className="block text-xs text-ink-muted">
                  Leave this unticked if you&apos;re not sure. Unticked contacts are marked No opt-in, and broadcasts and follow-ups skip them, which keeps your
                  number safe from being reported.
                </span>
              </span>
            </label>
          </SectionCard>

          {confirm.error ? (
            <p role="alert" className="text-sm text-danger-text">
              {describeError(confirm.error)}
            </p>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <Button
              variant="primary"
              loading={confirm.isPending}
              disabled={p.new + p.duplicates === 0 || (target === "existing" && !listId) || (target === "new" && !newListName.trim())}
              onClick={() =>
                confirm.mutate({
                  importId: p.importId,
                  listId: target === "existing" ? listId : undefined,
                  newListName: target === "new" ? newListName.trim() : undefined,
                  messagedFirst,
                })
              }
            >
              Import {p.new + p.duplicates} {p.new + p.duplicates === 1 ? "contact" : "contacts"}
            </Button>
            <Link href="/contacts" className="inline-flex h-11 items-center rounded-full px-4 text-sm font-medium text-ink-muted hover:bg-surface-3 hover:text-ink">
              Cancel
            </Link>
          </div>
        </>
      ) : null}
    </div>
  );
}

function Count({ label, value, tone }: { label: string; value: number; tone?: "good" | "bad" }) {
  return (
    <div className={cn("rounded-2xl px-3 py-2.5", tone === "good" ? "bg-lime-soft/60" : tone === "bad" ? "bg-danger-soft" : "bg-surface-2")}>
      <p className="font-display text-xl font-medium tabular-nums">{value}</p>
      <p className="text-xs text-ink-muted">{label}</p>
    </div>
  );
}
