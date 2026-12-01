# Frontend ↔ Backend API contract (draft)

Status: **proposed by frontend, awaiting Lead Developer confirmation.**
Source of truth for types: `src/lib/api/types.ts` and `src/lib/api/contract.ts`.

Every item below is an assumption the frontend currently builds against. Mark
each one ✅ confirmed / ✏️ changed during review. Until confirmed, the app runs
on the in-memory mock (`NEXT_PUBLIC_API_MODE=mock`), which implements exactly
this contract.

---

## 1. Conventions

| # | Assumption |
|---|------------|
| C1 | Base path `/api` (override with `NEXT_PUBLIC_API_BASE_URL`). JSON in and out. |
| C2 | Session via Auth.js cookie (`credentials: "same-origin"`). No tokens in JS. |
| C3 | Tenant is in the path: `/api/businesses/:businessId/...`. Backend **must** verify membership on every call. |
| C4 | A record from another tenant returns **404** (not 403), so IDs can't be probed. 403 is used for "member, but role not allowed". |
| C5 | Error body: `{ "error": { "code": string, "message": string, "fields"?: { [field]: string } } }`. `fields` used on 422 for inline form errors. |
| C6 | Status codes: 401 unauthenticated, 403 forbidden, 404 not found, 409 conflict, 422 validation, 429 rate-limited, 5xx server. |
| C7 | Timestamps are ISO-8601 UTC strings. |
| C8 | Enum values match Prisma exactly: `OWNER/STAFF`, `NEW/ENGAGED/FOLLOW_UP/CONVERTED/LOST/OPTED_OUT`, `INBOUND/OUTBOUND`. |
| C9 | `encryptedAuthBlob` and any provider credential are **never** serialized to the frontend. |

## 2. Endpoints

| Method | Path | Request | Response |
|---|---|---|---|
| GET | `/api/me` | — | `SessionDTO` `{ user, memberships[] }` |
| GET | `/api/businesses/:b/members` | — | `WorkspaceMember[]` |
| GET | `/api/businesses/:b/leads` | query, see §3 | `{ items: LeadListItem[], nextCursor: string \| null }` |
| PATCH | `/api/businesses/:b/leads/:leadId` | `UpdateLeadInput` (only changed fields) | `Lead` |
| GET | `/api/businesses/:b/conversations/:c` | — | `{ conversation, lead }` |
| GET | `/api/businesses/:b/conversations/:c/messages` | — | `Message[]` ascending by `createdAt` |
| GET | `/api/businesses/:b/conversations/:c/handoffs` | — | `HandoffEvent[]` ascending |
| POST | `/api/businesses/:b/conversations/:c/takeover` | — | `Conversation` |
| POST | `/api/businesses/:b/conversations/:c/resume` | — | `Conversation` (409 if not paused) |
| POST | `/api/businesses/:b/conversations/:c/messages` | `{ body, clientMessageId }` | `Message` (`deliveryState: QUEUED`) |
| POST | `/api/businesses/:b/conversations/:c/messages/:m/retry` | — | `Message` (409 unless `FAILED`) |

## 3. Lead list query

`status` (comma-separated), `assignee` (`me` \| `unassigned` \| userId),
`attention=needs_human`, `activityFrom` (inclusive ISO), `activityTo`
(exclusive ISO), `q` (name or WhatsApp digits), `cursor`, `limit` (default 24).

- **L1**: "Activity" = last message `createdAt`, falling back to `lead.updatedAt`.
- **L2**: Default sort is *attention first* (needs-human → person handling →
  ongoing → converted → closed), then most recent activity.
- **L3**: Cursor pagination with an opaque `nextCursor`.
- **L4 — Follow-up queue (FR-11)**: `queue=follow_up` returns leads with
  `followUpDueAt` set whose status is not `CONVERTED`, `LOST` or `OPTED_OUT`,
  sorted by `followUpDueAt` ascending (overdue first). Combines with `assignee`
  (`me` / `unassigned` / userId). Grouping into Overdue / Today / Tomorrow /
  Next 7 days / Later is done in the browser, in the viewer's time zone.
- **E1 — Lead export (CSV)**: built in the browser by paging `GET /leads` with
  the dashboard filters (`limit=100`), capped at 5,000 rows. No new endpoint
  needed. If exports must be audited or get bigger, the alternative is a
  server-side `GET /api/businesses/:b/leads/export.csv` with the same query.
  Message bodies are not exported.

## 4. Shapes & fields the schema in SDLC §2.3 doesn't list yet

| # | Field | Why the UI needs it |
|---|---|---|
| F1 | `LeadListItem = { lead, conversation: ConversationSummary \| null }` pre-joined, with `conversation.lastMessage` preview | Dashboard cards in one request |
| F2 | Embedded `UserSummary { id, name }` instead of bare IDs (`assignedUser`, `pausedBy`, `sentBy`, `actor`, `statusChangedBy`) | Show names without N extra lookups |
| F3 | `Lead.statusChangedBy` + `statusChangedAt` | FR-12: show who set the outcome and when |
| F4 | `Conversation.handoffReason`: `AI_UNCERTAIN \| SENSITIVE_TOPIC \| PAYMENT \| HANDOFF_RULE \| SPEND_CAP \| MANUAL` | Red card and alert explain *why* |
| F5 | `Conversation.lastResumedBy` + `lastResumedAt` | FR-10: show who resumed |
| F6 | `Message.author`: `CUSTOMER \| AI \| HUMAN` and `Message.sentBy` | Tell AI replies from staff replies |
| F7 | `Message.deliveryState`: `RECEIVED \| QUEUED \| SENT \| FAILED` + `failureReason` | FR-09 explicit send states |
| F8 | `HandoffEvent.action`: `AI_HANDOFF \| TAKEOVER \| RESUME` | Timeline audit rows |

## 5. Behaviour

- **B1 — "Needs a person"** is derived as `isAutomationPaused && pausedBy === null`
  (system paused, nobody claimed). Taking over sets `pausedBy` to the caller.
  No extra column needed if the backend keeps that invariant.
- **B2 — Takeover** is idempotent for the current holder; taking over from a
  teammate is allowed (the UI confirms first). The original `handoffReason` is kept.
- **B3 — Manual replies** are only accepted while the caller holds the
  conversation (`pausedBy.id === me`), else 409. Prevents AI + human double replies.
- **B4 — Idempotency:** `clientMessageId` dedupes manual sends; replaying it
  returns the original message.
- **B5 — Retry** is offered in the UI only for the sender's own failed manual
  replies; AI-message retries stay in the worker (FR-16, ≤3× backoff).
- **B6 — FOLLOW_UP** requires `assignedUserId` and `followUpDueAt` (422 with
  `fields` otherwise). Notes ≤ 2000 chars, name ≤ 80 chars (to confirm).
- **B8 — Follow-up queue actions** use the normal lead update (no new endpoint):
  **Done** sends `followUpDueAt: null`, plus `status: ENGAGED` when the lead is
  `FOLLOW_UP` (B6 needs a due date there); **+1 day** moves `followUpDueAt` a
  day later, counting from now if overdue. Both offer Undo (the reverse update).
- **B9 — Waiting time** on "needs a person" cards and the banner counts from
  `conversation.pausedAt`, so the AI handoff must set `pausedAt` when it pauses.
- **B7 — Live updates:** frontend polls (leads 10s, open conversation 4s, 1s
  while a message is `QUEUED`). Swap to SSE/WebSocket later without UI changes.

## 6. Sign-in (Auth.js, run by the backend)

The frontend only renders `/sign-in` and posts Auth.js's forms; provider config
and secrets stay in the backend. Code: `src/lib/api/auth-client.ts`.

| # | Assumption |
|---|------------|
| A1 | Auth.js **v5** at `/api/auth` (override with `NEXT_PUBLIC_AUTH_BASE_URL`), same origin as the app, so the session cookie is first-party. |
| A2 | Sign-in is **email magic link** only. Email provider id is `nodemailer` (override with `NEXT_PUBLIC_AUTH_EMAIL_PROVIDER`, e.g. `resend`). |
| A3 | The frontend calls `GET /api/auth/csrf`, then `POST /api/auth/signin/<provider>` (form: `email`, `csrfToken`, `callbackUrl`) and `POST /api/auth/signout` with header `X-Auth-Return-Redirect: 1`, expecting `{ url }` JSON instead of a 302. |
| A4 | Backend sets `pages: { signIn: "/sign-in", verifyRequest: "/sign-in?check=email", error: "/sign-in" }`. Error codes shown: `Verification`, `AccessDenied`, `Configuration` (others get a generic message). |
| A5 | Requesting a link answers the same whether or not the email has an account, so the form can't be used to find out who is registered. |
| A6 | Who may sign in: does the backend reject unknown emails (`AccessDenied`) or create a user with no workspace? The UI handles both (error message / "No workspace yet" screen with Sign out). |
| A7 | `GET /api/me` returns **401** when the cookie is missing or expired. Any 401 sends the user to `/sign-in?callbackUrl=<current path>` and back afterwards; only same-origin paths are accepted. |

## 7. Open questions for the Lead Developer / PO

1. Opted-out leads: the composer currently **warns but still allows** a manual
   reply (for answering a direct question). Should it hard-block instead? (PO)
2. Can STAFF resume automation, or only the person who took over / owners? UI
   currently allows any member with `conversation:takeover`.
3. Is a dedicated `GET /alerts/count` preferred over `attention=needs_human&limit=100`
   for the nav badge?
4. Confirm whether `waIdentifier` is stored as digits only (UI formats it as `+234 803 …`).
5. Sign-in: confirm A1–A4 (Auth.js version, provider id, `pages` config) and answer A6 (unknown emails: reject or create?).
6. Status counts: could `GET /leads` (or a small `GET /leads/counts`) return a
   count per status for the current filters? The UI would show them on the
   status tabs ("Follow-up 3"). Not built yet.
7. Follow-up "Done" moves a `FOLLOW_UP` lead back to `ENGAGED` (B8). Is that the
   right status, or should Done ask? (PO)
8. Lead photos: can the backend store or proxy the WhatsApp profile photo and
   return it as `lead.avatarUrl` (null when none)? The UI falls back to initials.
   WhatsApp's own photo links expire, so they shouldn't be passed through as-is.
