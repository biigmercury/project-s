"use client";

import { useId, useState, type FormEvent } from "react";
import { Check, Copy, Mail, Pencil, Plus, ShieldCheck, Trash2, UserPlus } from "lucide-react";
import { API_MODE } from "@/lib/api";
import { describeError, isApiError } from "@/lib/api/errors";
import type { Member, RoleDTO } from "@/lib/api/types";
import { formatRelativeShort } from "@/lib/format";
import { DEFAULT_PERMISSIONS, PERMISSION_GROUPS, type Permission } from "@/lib/session/permissions";
import { useCurrentUser } from "@/lib/session/session-context";
import { useMembers } from "@/features/leads/use-leads";
import {
  useDeleteRole,
  useInviteMember,
  useRemoveMember,
  useResendInvite,
  useRoles,
  useSaveRole,
  useUpdateMember,
} from "@/features/team/use-team";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Field, fieldDescribedBy, inputClass } from "@/components/ui/field";
import { Modal } from "@/components/ui/modal";
import { SwapIcon } from "@/components/ui/motion";
import { SectionCard } from "@/components/ui/section-card";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/ui/states";
import { SettingsTabs } from "@/components/settings/settings-tabs";

const ROLE_SUMMARY: Record<string, string> = {
  OWNER: "Everything, including the team, WhatsApp connection and spend limit.",
  MANAGER: "Leads, broadcasts, contacts, replies, reports and billing. Can view chats a teammate is handling.",
  STAFF: "Leads and follow-ups: take over chats, reply and update leads. No settings.",
};

/**
 * Used when the backend has no /roles route yet (v1 API): members still load and
 * can move between the built-in roles; custom roles wait for the backend.
 */
const BUILT_IN_ROLES: RoleDTO[] = [
  { id: "OWNER", name: "Owner", role: "OWNER", builtIn: true, permissions: [], memberCount: 0 },
  { id: "MANAGER", name: "Manager", role: "MANAGER", builtIn: true, permissions: [], memberCount: 0 },
  { id: "STAFF", name: "Staff", role: "STAFF", builtIn: true, permissions: [], memberCount: 0 },
];

export function TeamView() {
  const members = useMembers();
  const roles = useRoles();
  const rolesUnavailable = roles.isError;
  const roleList = roles.data ?? (rolesUnavailable ? BUILT_IN_ROLES : undefined);
  const [inviting, setInviting] = useState(false);
  const [editingRole, setEditingRole] = useState<RoleDTO | "new" | null>(null);

  return (
    <div className="reveal-children mx-auto max-w-3xl space-y-6">
      <div className="space-y-1">
        <h1 className="font-display text-2xl font-medium tracking-tight md:text-[1.75rem]">Settings</h1>
        <p className="text-sm text-ink-muted">Who&apos;s on your team and what each person can do.</p>
      </div>
      <SettingsTabs />

      <SectionCard
        title="Team members"
        description="Everyone sees all leads. Their role decides what they can do."
        action={
          <Button variant="primary" size="sm" icon={<UserPlus className="size-4" aria-hidden />} onClick={() => setInviting(true)} disabled={!roles.data}
            title={rolesUnavailable ? "Invites need the latest backend update." : undefined}
          >
            Invite someone
          </Button>
        }
      >
        {members.isPending || roles.isPending ? (
          <div role="status" className="space-y-3">
            <span className="sr-only">Loading team…</span>
            <Skeleton className="h-14 w-full rounded-2xl" />
            <Skeleton className="h-14 w-full rounded-2xl" />
          </div>
        ) : members.isError ? (
          <ErrorState title="Couldn't load your team" error={members.error} onRetry={() => void members.refetch()} />
        ) : (
          <ul className="divide-y divide-line">
            {members.data.map((m) => (
              <MemberRow key={m.id} member={m} roles={roleList ?? BUILT_IN_ROLES} />
            ))}
          </ul>
        )}
      </SectionCard>

      <SectionCard
        title="Roles"
        description="Built-in roles can't be changed. Make a custom role for anything else, like HR or Accounts."
        action={
          <Button size="sm" icon={<Plus className="size-4" aria-hidden />} onClick={() => setEditingRole("new")} disabled={rolesUnavailable}>
            New custom role
          </Button>
        }
      >
        {roles.data ? (
          <ul className="space-y-2">
            {roles.data.map((r) => (
              <li key={r.id} className="flex flex-wrap items-start gap-3 rounded-2xl bg-surface-2 px-4 py-3">
                <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full bg-surface-3 text-ink-muted">
                  <ShieldCheck className="size-4" aria-hidden />
                </span>
                <div className="min-w-[min(100%,12rem)] flex-1">
                  <p className="text-sm font-medium">
                    {r.name}
                    <span className="ml-2 text-xs font-normal text-ink-subtle">
                      {r.memberCount} {r.memberCount === 1 ? "person" : "people"}
                    </span>
                  </p>
                  <p className="text-xs text-ink-muted">
                    {ROLE_SUMMARY[r.id] ?? `${r.permissions.length} actions: ${summarise(r.permissions)}`}
                  </p>
                </div>
                {!r.builtIn ? (
                  <Button variant="ghost" size="sm" icon={<Pencil className="size-4" aria-hidden />} onClick={() => setEditingRole(r)}>
                    Edit
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        ) : rolesUnavailable ? (
          <p className="rounded-2xl bg-surface-2 px-4 py-3 text-sm text-ink-muted">
            Custom roles and email invites aren&apos;t switched on for this workspace yet. They&apos;ll appear here once the latest backend update is live.
          </p>
        ) : (
          <Skeleton className="h-24 w-full rounded-2xl" />
        )}
      </SectionCard>

      {inviting && roles.data ? <InviteModal roles={roles.data} onClose={() => setInviting(false)} /> : null}
      {editingRole ? <RoleEditor role={editingRole === "new" ? null : editingRole} onClose={() => setEditingRole(null)} /> : null}
    </div>
  );
}

function summarise(permissions: string[]): string {
  const labels = PERMISSION_GROUPS.flatMap((g) => g.items)
    .filter((i) => permissions.includes(i.key))
    .map((i) => i.label.toLowerCase());
  return labels.length > 3 ? `${labels.slice(0, 3).join(", ")} and ${labels.length - 3} more` : labels.join(", ");
}

/** Roles a member can be given: everything except Owner (a business has one owner). */
function assignable(roles: RoleDTO[]) {
  return roles.filter((r) => r.id !== "OWNER");
}

function MemberRow({ member, roles }: { member: Member; roles: RoleDTO[] }) {
  const me = useCurrentUser();
  const update = useUpdateMember();
  const remove = useRemoveMember();
  const resend = useResendInvite();
  const [confirmRemove, setConfirmRemove] = useState(false);
  const selectId = useId();
  const isOwner = member.role === "OWNER";
  const invited = member.status === "INVITED";
  const error = update.error ?? remove.error ?? resend.error;

  return (
    <li className="flex flex-wrap items-center gap-3 py-3">
      <Avatar name={member.name || member.email} seed={member.id} />
      <div className="min-w-[min(100%,10rem)] flex-1">
        <p className="truncate text-sm font-medium">
          {member.name || member.email}
          {member.id === me.id ? <span className="ml-1.5 text-xs font-normal text-ink-subtle">(you)</span> : null}
        </p>
        <p className="truncate text-xs text-ink-muted">
          {invited ? `Invite sent ${formatRelativeShort(member.joinedAt)} to ${member.email}` : member.email}
        </p>
      </div>

      {isOwner ? (
        <span className="rounded-full bg-lime-soft px-3 py-1 text-xs font-medium text-ink">Owner</span>
      ) : (
        <>
          <label htmlFor={selectId} className="sr-only">
            Role for {member.name || member.email}
          </label>
          <select
            id={selectId}
            value={member.roleId ?? member.role}
            disabled={update.isPending}
            onChange={(e) => update.mutate({ userId: member.id, roleId: e.target.value })}
            className={`${inputClass} w-auto min-w-32 py-2`}
          >
            {assignable(roles).map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
          {invited ? (
            <Button
              variant="ghost"
              size="sm"
              loading={resend.isPending}
              icon={resend.isSuccess ? <Check className="size-4" aria-hidden /> : <Mail className="size-4" aria-hidden />}
              onClick={() => resend.mutate(member.id)}
            >
              {resend.isSuccess ? "Sent" : "Resend"}
            </Button>
          ) : null}
          {member.id !== me.id ? (
            <Button
              variant="ghost"
              size="sm"
              aria-label={`Remove ${member.name || member.email}`}
              icon={<Trash2 className="size-4" aria-hidden />}
              onClick={() => setConfirmRemove(true)}
            />
          ) : null}
        </>
      )}

      {error ? (
        <p role="alert" className="w-full text-sm text-danger-text">
          {describeError(error)}
        </p>
      ) : null}

      <ConfirmDialog
        open={confirmRemove}
        tone="danger"
        title={invited ? `Cancel the invite to ${member.email}?` : `Remove ${member.name} from the team?`}
        description={
          invited
            ? "The link in their email stops working."
            : "They're signed out of this business straight away. Chats they were handling go back to the queue as Needs a person."
        }
        confirmLabel={invited ? "Cancel invite" : "Remove"}
        loading={remove.isPending}
        onCancel={() => setConfirmRemove(false)}
        onConfirm={() => remove.mutate(member.id, { onSuccess: () => setConfirmRemove(false) })}
      />
    </li>
  );
}

function InviteModal({ roles, onClose }: { roles: RoleDTO[]; onClose: () => void }) {
  const invite = useInviteMember();
  const [email, setEmail] = useState("");
  const [roleId, setRoleId] = useState("STAFF");
  const [copied, setCopied] = useState(false);
  const emailId = useId();
  const roleFieldId = useId();
  const fieldError = isApiError(invite.error) ? invite.error.field : null;
  const emailError = fieldError?.name === "email" ? fieldError.message : undefined;
  const selected = roles.find((r) => r.id === roleId);
  // Mock mode sends no email; show the link so the accept page can be tried.
  const mockLink = API_MODE === "mock" && invite.data ? `${window.location.origin}/invite/inv-${invite.data.id}` : null;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    invite.mutate({ email: email.trim(), roleId });
  };

  if (invite.isSuccess) {
    return (
      <Modal
        open
        title="Invite sent"
        description={`${invite.data.email} gets an email with a link to join. It works for 7 days.`}
        onClose={onClose}
        footer={
          <Button variant="primary" onClick={onClose}>
            Done
          </Button>
        }
      >
        {mockLink ? (
          <div className="space-y-2 rounded-2xl bg-surface-3 p-3 text-xs">
            <p className="text-ink-muted">Mock mode doesn&apos;t send email. Open this link in a private window to accept:</p>
            <div className="flex items-center gap-2">
              <code className="min-w-0 flex-1 truncate">{mockLink}</code>
              <Button
                size="sm"
                variant="ghost"
                icon={<SwapIcon swapKey={copied ? "check" : "copy"}>{copied ? <Check className="size-4 text-lime-text" /> : <Copy className="size-4" />}</SwapIcon>}
                onClick={() => {
                  void navigator.clipboard.writeText(mockLink);
                  setCopied(true);
                }}
              >
                {copied ? "Copied" : "Copy"}
              </Button>
            </div>
          </div>
        ) : null}
      </Modal>
    );
  }

  return (
    <Modal
      open
      title="Invite someone"
      description="They get an email with a link to set their name and password."
      onClose={onClose}
      busy={invite.isPending}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={invite.isPending}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form="invite-form" loading={invite.isPending}>
            Send invite
          </Button>
        </>
      }
    >
      <form id="invite-form" onSubmit={submit} className="space-y-4" noValidate>
        <Field id={emailId} label="Email" error={emailError}>
          <input
            id={emailId}
            type="email"
            autoComplete="off"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            aria-invalid={Boolean(emailError) || undefined}
            aria-describedby={fieldDescribedBy(emailId, { error: emailError })}
            className={inputClass}
            placeholder="name@example.com"
          />
        </Field>
        <Field id={roleFieldId} label="Role" hint={selected ? (ROLE_SUMMARY[selected.id] ?? summarise(selected.permissions)) : undefined}>
          <select
            id={roleFieldId}
            value={roleId}
            onChange={(e) => setRoleId(e.target.value)}
            aria-describedby={fieldDescribedBy(roleFieldId, { hint: "x" })}
            className={inputClass}
          >
            {assignable(roles).map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
        </Field>
        {invite.error && !emailError ? (
          <p role="alert" className="text-sm text-danger-text">
            {describeError(invite.error)}
          </p>
        ) : null}
      </form>
    </Modal>
  );
}

function RoleEditor({ role, onClose }: { role: RoleDTO | null; onClose: () => void }) {
  const save = useSaveRole();
  const del = useDeleteRole();
  const [name, setName] = useState(role?.name ?? "");
  const [picked, setPicked] = useState<Set<string>>(() => new Set(role?.permissions ?? []));
  const [confirmDelete, setConfirmDelete] = useState(false);
  const nameId = useId();
  const fieldError = isApiError(save.error) ? save.error.field : null;
  const nameError = fieldError?.name === "name" ? fieldError.message : undefined;

  const toggle = (key: Permission) =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    save.mutate({ roleId: role?.id ?? null, input: { name: name.trim(), permissions: [...picked] } }, { onSuccess: onClose });
  };

  return (
    <Modal
      open
      size="lg"
      title={role ? `Edit ${role.name}` : "New custom role"}
      description="Tick what people with this role can do. Only the owner can manage the team."
      onClose={onClose}
      busy={save.isPending || del.isPending}
      footer={
        <>
          {role ? (
            <Button variant="outline-danger" className="sm:mr-auto" icon={<Trash2 className="size-4" aria-hidden />} onClick={() => setConfirmDelete(true)}>
              Delete role
            </Button>
          ) : null}
          <Button variant="ghost" onClick={onClose} disabled={save.isPending}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form="role-form" loading={save.isPending}>
            {role ? "Save role" : "Create role"}
          </Button>
        </>
      }
    >
      <form id="role-form" onSubmit={submit} className="space-y-5" noValidate>
        <Field id={nameId} label="Role name" error={nameError}>
          <input
            id={nameId}
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={40}
            placeholder="e.g. HR, Accounts, Developer"
            aria-invalid={Boolean(nameError) || undefined}
            aria-describedby={fieldDescribedBy(nameId, { error: nameError })}
            className={inputClass}
          />
        </Field>

        <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
          <span>Start from:</span>
          <Button size="sm" variant="ghost" onClick={() => setPicked(new Set(DEFAULT_PERMISSIONS.STAFF))}>
            Staff
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setPicked(new Set(DEFAULT_PERMISSIONS.MANAGER))}>
            Manager
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setPicked(new Set())}>
            Nothing
          </Button>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          {PERMISSION_GROUPS.map((group) => (
            <fieldset key={group.group} className="space-y-2 rounded-2xl bg-surface p-3">
              <legend className="px-1 text-xs font-medium tracking-wide text-ink-subtle uppercase">{group.group}</legend>
              {group.items.map((item) => (
                <label key={item.key} className="flex cursor-pointer items-start gap-2.5 rounded-xl px-1 py-1 text-sm hover:bg-surface-2">
                  <input
                    type="checkbox"
                    checked={picked.has(item.key)}
                    onChange={() => toggle(item.key)}
                    className="mt-0.5 size-4 shrink-0 accent-[var(--color-lime-strong)]"
                  />
                  <span>{item.label}</span>
                </label>
              ))}
            </fieldset>
          ))}
        </div>

        {save.error && !nameError ? (
          <p role="alert" className="text-sm text-danger-text">
            {describeError(save.error)}
          </p>
        ) : null}
        {del.error ? (
          <p role="alert" className="text-sm text-danger-text">
            {describeError(del.error)}
          </p>
        ) : null}
      </form>

      {role ? (
        <ConfirmDialog
          open={confirmDelete}
          tone="danger"
          title={`Delete the ${role.name} role?`}
          description="People who have it need another role first."
          confirmLabel="Delete role"
          loading={del.isPending}
          onCancel={() => setConfirmDelete(false)}
          onConfirm={() =>
            del.mutate(role.id, {
              onSuccess: onClose,
              onSettled: () => setConfirmDelete(false),
            })
          }
        />
      ) : null}
    </Modal>
  );
}
