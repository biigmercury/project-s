# API reference

Base URL in development: `http://localhost:4000`. Send requests with `credentials: "include"`; sign-in sets an httpOnly `sb_session` cookie.

Errors always look like `{ "error": { "code": "validation_error", "message": "..." } }`.

## Auth
| Method | Path | Body | Returns |
|---|---|---|---|
| POST | `/auth/login` | `{ email, password }` | `{ user, businesses: [{ id, name, slug, role }] }` |
| POST | `/auth/logout` | | 204 |
| GET | `/auth/me` | | same as login |
| PATCH | `/auth/me` | `{ name }` | same as login |
| POST | `/auth/change-password` | `{ currentPassword, newPassword }` | 204; signs out your other sessions |

Passwords need 8+ characters with letters and numbers. Sign-in allows 10 attempts per 15 minutes.

## Workspaces
| Method | Path | Notes |
|---|---|---|
| POST | `/businesses` | `{ name }` creates a workspace; you become its owner |
| GET | `/businesses/:businessId` | `{ id, name, slug, role }` |
| PATCH | `/businesses/:businessId` | `{ name }`, owner only |

Use `businesses` for the workspace switcher and `role` (`OWNER` / `STAFF`) for the role badge. **v2:** `role` also takes `MANAGER` and `CUSTOM`, and each business adds `roleId`, `roleName` and `permissions` (see [v2 additions](#v2-additions-proposed)).

All routes below are under `/businesses/:businessId` and require membership in that business.

## Conversations (dashboard + conversation view)
| Method | Path | Notes |
|---|---|---|
| GET | `/conversations` | Query: `search`, `assignee` (`me` \| `unassigned` \| userId), `since` (`today` \| `7d` \| `30d`), `status` (`NEW` \| `ENGAGED` \| `FOLLOW_UP` \| `CONVERTED` \| `LOST` \| `OPTED_OUT`), `state`, `limit`, `cursor`. Needs-a-person first, then newest. |
| GET | `/conversations/summary` | `{ needsPerson, personHandling, statusCounts, total }` for the red banner and tab counts |
| GET | `/conversations/:id` | Conversation + `timeline` (messages and events, oldest first) |
| POST | `/conversations/:id/take-over` | Pauses auto-reply; the caller handles the chat |
| POST | `/conversations/:id/resume` | Turns auto-reply back on |
| POST | `/conversations/:id/messages` | `{ text }`; only after take-over. Returns the message with `sendState: "PENDING"` |
| POST | `/conversations/:id/messages/:messageId/retry` | Retry a failed send |
| POST | `/conversations/:id/close` / `/reopen` | |
| POST | `/conversations/:id/hand-back` | **v2.** Handler only; see [Handling lock](#handling-lock) |

**Card / header state** (`state`): `NEEDS_PERSON`, `PERSON_HANDLING`, `AUTO_REPLYING`, `CONVERTED`, `LOST` (lost or opted-out), `CLOSED`.
`handoffReason` is the line under "Needs a person" (e.g. `Asked about "payment"`). `takenOverBy` gives "Tunde is handling".

List item extras: `lastMessage { text, senderType, senderName, sendState, createdAt }` and `lastReplyFailed` ("Last reply not sent").

**Timeline items**
- `kind: "message"`: `senderType` is `CUSTOMER`, `AUTOMATION` (auto-reply) or `USER` (with `sender { id, name }`); `sendState` is `RECEIVED` \| `PENDING` \| `SENT` \| `FAILED`.
- `kind: "event"`: `type` is `HANDOFF_REQUESTED`, `TAKEN_OVER`, `RESUMED`, `CLOSED`, `REOPENED`, `STATUS_CHANGED`, `ASSIGNED`, `OPTED_OUT`; `actor` is null when the system did it.

## Leads
| Method | Path | Notes |
|---|---|---|
| GET | `/leads/:id` | |
| PATCH | `/leads/:id` | Any of `{ name, source, notes, status, assigneeId, followUpDueAt }`. `FOLLOW_UP` requires an assignee and due date. |
| DELETE | `/leads/:id` | Owner only; deletes the lead and all its messages |
| GET | `/leads/follow-ups` | Follow-up queue, soonest first. `?assignee=me` |
| GET | `/leads/export.csv` | `?ids=a,b,c` or `?status=`; `&includeMessages=true` adds messages |
| GET | `/leads/:id/export.csv` | One chat as a single table (the conversation page's "Export chat") |

**CSV columns.** Both exports are UTF-8 with a BOM (opens correctly in Excel). Cells starting with `= + - @` get a leading `'` so spreadsheets don't run them as formulas (phone numbers show as `'+234…`).
- Leads export: `Name, WhatsApp name, Phone, Status, Assignee, Follow-up due, Courses asked about, Source, First contact, Last message, Notes` (times in UTC, ISO 8601). With `includeMessages=true`, a blank row and a second table follow: `Lead, Phone, Time, Direction, Sender, Text, Send state`.
- Chat export: `Customer, Phone, Time, From, Sender, Message, Status`, oldest first. `Time` is `YYYY-MM-DD HH:mm` in the business's time zone. `From` is `Customer`, `Auto-reply` or `Team`; `Sender` is the customer's name, `Auto-reply`, the staff member's name, or `Sent from the WhatsApp phone`. `Status` is `Received`, `Sending`, `Sent` or `Not sent`. File name: `chat-<customer>-<phone digits>-<date>.csv`. Counts toward the export rate limit.

Lead fields include `displayName` (name, else WhatsApp name, else phone), `followUpState` (`OVERDUE` \| `DUE_TODAY` \| `DUE_TOMORROW` \| `DUE_LATER` \| `NONE`), `statusSetBy` / `statusSetByAutomation` / `statusSetAt`, and `interests` (courses asked about).

## Reply library and settings (writes are owner only)
| Method | Path | Notes |
|---|---|---|
| GET / POST | `/replies` | `{ title, body, menuLabel, menuOrder?, priority?, active?, keywords: [] }` |
| PATCH / DELETE | `/replies/:id` | 409 if a keyword is already used by another reply |
| PUT | `/replies/order` | `{ order: [replyId, ...] }` sets menu order |
| POST | `/replies/test` | `{ text }` → what would be sent; sends nothing |
| GET / PATCH | `/settings` | auto-reply on/off, menu intro, handoff message, keyword lists, cooldown, grouping delay |

Settings fields: `autoReplyEnabled`, `welcomeMenuIntro`, `handoffMessage`, `handoffKeywords`, `optOutKeywords`, `greetingKeywords`, `replyCooldownMinutes`, `groupingDelaySeconds`, `maxRepliesPerMessage`, `messageRetentionDays`, `businessHoursEnabled`, `timezone` (e.g. `Africa/Lagos`), `businessHours` (`{ mon: { open: "09:00", close: "17:00" } | null, ... }`), `afterHoursMode` (`REPLIES_CONTINUE`: course replies still go out and handoffs get the after-hours message; `AWAY_ONLY`: only the after-hours message), `afterHoursMessage`, `sourceRules` (`[{ phrase: "instagram", source: "Instagram bio link" }]`, matched against a new customer's first message).

## Members (writes are owner only)

> **v2:** `POST /members` with a starting password is replaced by email invites (`POST /members/invite`), and `role` by `roleId`. See [Team, invites and roles](#team-invites-and-roles).

| Method | Path | Notes |
|---|---|---|
| GET | `/members` | `[{ id, name, email, role, joinedAt }]`, also for assignee pickers |
| POST | `/members` | `{ email, name, role?, password }`. New people get an account with that starting password; existing accounts are just added |
| PATCH | `/members/:userId` | `{ role }`; a business always keeps one owner |
| DELETE | `/members/:userId` | Unassigns their leads; chats they were handling go back to "needs a person"; ends their sessions |
| POST | `/members/:userId/reset-password` | `{ password }`; only for people who belong to no other business |

## WhatsApp connection
| Method | Path | Notes |
|---|---|---|
| GET | `/whatsapp` | `{ status, phone, connectedAt, lastError, qr, pairingCode }`. `qr` is an image data URL while `status` is `WAITING_QR`. `pairingCode` is the 8-character code for linking by number (see `POST /whatsapp/pair`), else `null` |
| POST | `/whatsapp/pair` | Owner only. Body `{ phone }` with country code (`+234 801 234 5678`; spaces and `+` are fine, a leading `0` is rejected with 400). `202`; poll or listen for `connection.updated`, then `GET /whatsapp` shows `pairingCode` within a few seconds while `WAITING_QR`. `409` if a number is already linked. For one-phone users: the person types the code in WhatsApp > Linked devices > Link a device > **Link with phone number instead** |
| POST | `/whatsapp/connect` / `/disconnect` / `/reconnect` | Owner only |

## Stats (FR-17)
| Method | Path | Notes |
|---|---|---|
| GET | `/stats?period=today\|7d\|30d` | Lead counts, new leads, messages in/out/failed, replies, menus, handoffs, top replies, connection state |
| GET | `/stats/unmatched?limit=50` | Recent customer messages that matched no keyword, to add missing keywords |

## Live updates
`GET /events` is a Server-Sent Events stream. Each `change` event carries ids only (no message text); refetch what's on screen.

```js
const es = new EventSource(`${API}/businesses/${businessId}/events`, { withCredentials: true });
es.addEventListener("change", (e) => {
  const evt = JSON.parse(e.data); // { type, conversationId?, messageId?, leadId?, at }
});
```

Event types: `conversation.updated`, `message.created`, `message.updated`, `lead.updated`, `lead.deleted`, `connection.updated` (also fires when a new QR is ready), `replies.updated`, `settings.updated`.

## Rate limits
Sending messages: 30 per minute per user. CSV export: 20 per hour per user. WhatsApp connect actions: 10 per 10 minutes. A limited request returns 429 with a `Retry-After` header.

## Other behaviour worth knowing
- Messages staff type in the WhatsApp phone app appear in the timeline as `senderType: "USER"` with `sender: null` ("sent from phone"), and pause auto-reply for that chat (`TAKEN_OVER` event with detail "Replied from the WhatsApp app").
- Message text older than `messageRetentionDays` (default 90) is deleted nightly. Leads stay.

---

# v2 additions (proposed)

PRD v4 scope, agreed with the PM on 10 Dec 2026. The frontend is built against a mock that follows these shapes exactly (`frontend/src/lib/api/contract.ts` and `types.ts`). Anything here can still change: tell the frontend before building it differently. Unless a row says otherwise, routes are under `/businesses/:businessId`.

Money is always in **minor units** (kobo for `NGN`) with a `currency` field next to it. Lists that page use `{ items, nextCursor }`.

## Roles and permissions

Four kinds of role: `OWNER`, `MANAGER`, `STAFF`, `CUSTOM`. The session returns, for each business:

```json
{ "id": "biz_1", "name": "Skillboost", "slug": "skillboost", "role": "CUSTOM",
  "roleId": "role_hr", "roleName": "HR", "permissions": ["conversation:takeover", "..."] }
```

The frontend trusts `permissions` to show or hide things; **the backend must enforce the same list on every route** (403 `forbidden`). The Owner always has everything. Everyone can see all leads: there is no lead assignment for visibility.

| Permission | Owner | Manager | Staff | What it allows |
|---|:-:|:-:|:-:|---|
| `conversation:takeover` | ✓ | ✓ | ✓ | Take over a chat that needs a person |
| `conversation:reply` | ✓ | ✓ | ✓ | Send messages in a chat you handle |
| `conversation:view-locked` | ✓ | ✓ | | Open a chat someone else is handling (read only) |
| `lead:update` | ✓ | ✓ | ✓ | Edit status, notes, source, follow-up date |
| `followup:view` | ✓ | ✓ | ✓ | Follow-ups page |
| `followup:schedule` | ✓ | ✓ | ✓ | Schedule follow-up messages |
| `lead:export` | ✓ | ✓ | ✓ | CSV exports |
| `lead:delete` | ✓ | | | Delete a lead and its messages |
| `contacts:import` | ✓ | ✓ | | Import contact files |
| `contacts:lists` | ✓ | ✓ | | Contacts page, create/rename/delete lists |
| `broadcast:send` | ✓ | ✓ | | Broadcasts |
| `replies:view` | ✓ | ✓ | ✓ | See the reply library |
| `replies:edit` | ✓ | ✓ | | Change replies |
| `insights:view` | ✓ | ✓ | | Insights / stats |
| `billing:view` | ✓ | ✓ | | Billing page |
| `settings:view` | ✓ | ✓ | | Settings page (Staff can't see Settings at all) |
| `settings:edit` | ✓ | | | Change settings |
| `connection:manage` | ✓ | | | Connect/disconnect WhatsApp, add numbers, chat sync |
| `members:manage` | ✓ | | | Team, invites and custom roles (Owner only, can't be given to other roles) |

## Auth (v2)

Not under `/businesses`.

| Method | Path | Body | Returns |
|---|---|---|---|
| POST | `/auth/signup` | `{ name, businessName, email, password }` | 204; emails a 6-digit code. 409 `email: An account with this email already exists` |
| POST | `/auth/verify-email` | `{ email, code }` | Session (same as login); creates the business with the caller as Owner. 400 `code: ...` when wrong or expired (15 min) |
| POST | `/auth/resend-code` | `{ email }` | 204; at most once a minute |
| POST | `/auth/forgot-password` | `{ email }` | 204 always (don't reveal whether the email exists); emails a link to `/reset-password?token=...`, valid 1 hour |
| POST | `/auth/reset-password` | `{ token, password }` | 204; ends every session for that user |
| GET | `/auth/google?returnTo=/path` | | Redirects to Google. On return, sets the session cookie and redirects to the frontend `returnTo` (only same-site paths). On failure redirect to `/sign-in?error=google` |
| GET | `/invites/:token` | | `{ email, businessName, roleName, invitedBy, hasAccount }`. 404 when used or expired (7 days) |
| POST | `/invites/:token/accept` | `{ name?, password? }` (only when `hasAccount` is false) | Session; adds the membership |
| PATCH | `/auth/me` | `{ tourCompleted: true }` | Session. Sets `user.tourCompletedAt` to now (once; later calls keep the first time) |

**Welcome tour.** `user` in every session response (login, `/auth/me`, verify-email, invite accept) adds `tourCompletedAt: string | null`. The frontend shows a one-time tour while it is `null` and calls the PATCH above when the person finishes or skips it, so it never shows again on any device.

- Schema: `tourCompletedAt DateTime?` on `User`.
- New accounts (sign-up, Google, invite with no account yet) start at `null`, so invited team members see the tour too.
- Migration: set it to `now()` for existing users, so current accounts don't suddenly get the tour.
- It's per account, not per business: someone who already has an account and joins a second business doesn't see it again.

## Team, invites and roles

| Method | Path | Notes |
|---|---|---|
| GET | `/members` | Adds `roleId`, `roleName`, `status` (`ACTIVE` \| `INVITED`) |
| POST | `/members/invite` | `{ email, roleId }` → Member with `status: "INVITED"`; emails a link to `/invite/:token`. 409 if already a member |
| POST | `/members/:userId/resend-invite` | New token, old one stops working |
| PATCH | `/members/:userId` | `{ roleId }`. A business always keeps one Owner |
| DELETE | `/members/:userId` | Also cancels a pending invite. Chats they were handling go back to the queue |
| GET | `/roles` | `{ items: [{ id, name, role, builtIn, permissions, memberCount }] }`. Built-in Owner, Manager and Staff are listed with `builtIn: true` |
| POST | `/roles` | `{ name, permissions: [] }` → custom role. Unknown permissions and `members:manage` are rejected |
| PATCH | `/roles/:id` | `{ name?, permissions? }`; built-in roles can't change. Members' sessions pick up the change on next `/auth/me` |
| DELETE | `/roles/:id` | 409 while anyone still has the role |

All of these need `members:manage`.

## Handling lock

One person handles a chat at a time.

- `POST /take-over` when someone else is already handling → **409** `conversation_taken` ("Tunde is already handling this chat"). The first person wins.
- `GET /conversations/:id` for a chat someone else handles, by a user without `conversation:view-locked` → **403** with `code: "conversation_locked"`. Owners and Managers can open it read only.
- Only the handler can `messages`, `resume`, `close` or `hand-back` (409 "Only Tunde can do this while they're handling the chat" otherwise). The Owner can also `hand-back` to release a chat.
- `POST /hand-back`: state goes back to `NEEDS_PERSON`, `takenOverBy` is cleared, a `HANDED_BACK` timeline event is added, and a `HANDED_BACK` notification goes to everyone with `conversation:takeover`. There is **no timeout**: a chat only returns to the queue when handed back.
- New timeline event type: `HANDED_BACK`.

## Notifications and push

| Method | Path | Notes |
|---|---|---|
| GET | `/notifications?unread=true` | `{ items: [{ id, type, conversationId, text, createdAt, readAt }], unread }`, newest first, last 50. `text` is ready to show |
| POST | `/notifications/read` | `{ ids: [] }` or `{ all: true }` → 204 |
| GET / PATCH | `/notifications/settings` | Per user, per business: `{ needsPerson, handedBack, broadcastDone, sound }` |
| GET | `/push/public-key` | **Not under /businesses.** `{ key }`: the VAPID public key, or null when push is off |
| POST | `/push/subscribe` | **Not under /businesses.** Body is the browser's `PushSubscription.toJSON()` (`{ endpoint, keys: { p256dh, auth } }`) |
| DELETE | `/push/subscribe` | `{ endpoint }` |

Types: `NEEDS_PERSON`, `HANDED_BACK`, `BROADCAST_DONE`, `IMPORT_DONE`, `SPEND_LIMIT`.

When a chat needs a person, create one notification per user with `conversation:takeover` (respecting their `needsPerson` setting) and send a Web Push to each of their subscriptions. Push payload (read by `frontend/public/sw.js`):

```json
{ "title": "Ifeoma Nwosu needs a person", "body": "Asked about \"payment\"", "url": "/conversations/conv_1", "tag": "conv_1" }
```

Delete a subscription when the push service answers 404 or 410. The frontend polls `/notifications` every 8 seconds while open; SSE can also fire `notification.created`.

## Contacts, lists and import

| Method | Path | Notes |
|---|---|---|
| GET | `/contacts` | Query: `search`, `listId`, `optIn` (`OPTED_IN` \| `UNKNOWN` \| `OPTED_OUT`), `limit`, `cursor`. Returns `{ items, nextCursor, total }`. Item: `{ id, name, phone, optIn, optInSource, listIds, conversationId, createdAt }` |
| GET | `/lists` | `{ items: [{ id, name, contactCount, optedInCount, createdAt }] }` |
| POST | `/lists` | `{ name }`; 409 on a duplicate name |
| PATCH / DELETE | `/lists/:id` | `{ name }` / deletes the list only, never its contacts |
| POST | `/contacts/import/preview` | `multipart/form-data`, field `file`. CSV, `.xlsx`/`.xls`, or `.vcf`; 5 MB max. Saves nothing. Returns `{ importId, fileName, fileType, total, new, duplicates, invalid, sample: [{ name, phone, status, reason? }] }` (first 8 rows) |
| POST | `/contacts/import/confirm` | `{ importId, listId? \| newListName?, messagedFirst }` → `{ added, updated, skipped, listId }`. `importId` expires (suggest 30 minutes): 400 `importId: ...` |

Phones are normalised to E.164 (Nigerian `080…` → `+23480…`). For CSV/Excel, find the `phone` column by header (`phone`, `mobile`, `whatsapp`, `number`) and `name` likewise. Duplicates are phones already in the business: add them to the list, don't create them again.

**Opt-in.** Every contact and lead has `optIn`:
- `OPTED_IN`: they messaged the business first (every lead from WhatsApp), or were imported with `messagedFirst: true`. `optInSource` says which (e.g. `Messaged first`, `Imported: november.csv`).
- `UNKNOWN`: imported without that tick. Broadcasts and scheduled follow-ups skip them.
- `OPTED_OUT`: sent an opt-out keyword. Gets no automated messages ever again.

Lead responses add `optIn`. **The leads CSV export should add an `Opt-in` column** after `Status`.

**Dashboard filters.** `GET /conversations` takes two more optional query params: `optIn` (`OPTED_IN` \| `UNKNOWN` \| `OPTED_OUT`) and `listId` (only leads in that contact list). Both combine with the existing filters (AND).

## Chat sync and sorting

Needs `connection:manage`.

| Method | Path | Notes |
|---|---|---|
| GET | `/sync` | `{ status, sortMode, consentAt, chatsFound, chatsSorted, needsReview, startedAt, finishedAt }`. `status`: `NOT_STARTED` \| `SYNCING` \| `SORTING` \| `DONE` \| `FAILED` |
| POST | `/sync` | `{ sortMode: "MANUAL" \| "AUTOMATIC", consent }`. `AUTOMATIC` needs `consent: true` (400 otherwise); store `consentAt`. 409 while a sync runs or WhatsApp isn't connected |
| GET | `/sync/review` | `{ items: [{ leadId, conversationId, name, phone, suggestedStatus, confidence, lastMessage }] }` |
| POST | `/sync/review/:leadId` | `{ status }` sets the lead's status and removes it from review |

Sync imports the chats the phone shares into leads (as `NEW` with `MANUAL`). `AUTOMATIC` reads only each chat's last messages to pick a status with the ML sorter. Anything under the confidence threshold (suggest 0.7) goes to review instead of being set. The frontend polls `/sync` every 1.5 s while `SYNCING`/`SORTING`.

## Scheduled follow-ups

Needs `followup:schedule` to write, `followup:view` to read.

| Method | Path | Notes |
|---|---|---|
| GET | `/scheduled` | Query: `leadId`, `state=SCHEDULED`. Soonest first. Item: `{ id, leadId, conversationId, leadName, text, sendAt, state, cancelReason, createdBy, createdAt }` |
| POST | `/scheduled` | `{ leadId, text, sendAt }` |
| PATCH | `/scheduled/:id` | `{ text?, sendAt? }`; only while `SCHEDULED` |
| POST | `/scheduled/:id/cancel` | `cancelReason: "BY_USER"` |

`state`: `SCHEDULED` \| `SENT` \| `CANCELLED` \| `FAILED`. `cancelReason`: `REPLIED`, `OPTED_OUT`, `CONVERTED`, `LOST`, `BY_USER`, `CAP_REACHED`, `IGNORED`.

Rules:
- The lead must be `OPTED_IN` and not `CONVERTED`, `LOST` or `OPTED_OUT`: 409 with a message saying why.
- `sendAt` at least 5 minutes ahead (400 `sendAt: ...`); suggest a 60-day maximum.
- `text` 1–1000 characters. The dialog warns when there's no opt-out line ("Reply STOP…") but doesn't block it.
- Outside the 24-hour window it goes out as the utility template (cost category `FOLLOW_UP`).

Cancel automatically:
- `REPLIED`: when the customer sends any message.
- `OPTED_OUT`: when they opt out.
- `CONVERTED` / `LOST`: when the lead's status changes to that.
- `CAP_REACHED`: when the business's daily cap on automated messages is reached.
- `IGNORED`: after 3 follow-ups in a row get no reply.

## Broadcasts

Needs `broadcast:send`.

| Method | Path | Notes |
|---|---|---|
| GET | `/broadcasts` | `{ items }`, newest first |
| GET | `/broadcasts/:id` | Broadcast |
| POST | `/broadcasts/estimate` | `{ listId \| null }` → `{ recipients, skippedOptedOut, skippedNoOptIn, costMinor, currency, durationMinutes, remainingAfterMinor }`. `null` list = every opted-in contact. `remainingAfterMinor` is null when no limit is set |
| POST | `/broadcasts` | `{ name, text, templateName?, listId \| null, scheduledAt? }`. Sends now, or at `scheduledAt` |
| POST | `/broadcasts/:id/pause` / `/resume` | |

Broadcast: `{ id, name, text, templateName, listId, listName, state, scheduledAt, startedAt, finishedAt, counts: { total, sent, delivered, read, replied, failed }, costMinor, currency, createdBy, createdAt }`. `state`: `DRAFT` (scheduled) \| `SENDING` \| `PAUSED` \| `DONE` \| `FAILED`.

- Only `OPTED_IN` contacts get it. Opted-out and unknown contacts are skipped and counted in the estimate.
- `text` must contain "STOP" (400 `text: ...`).
- Send at a safe pace: **20 per minute**.
- If the spend limit's action is `BLOCK` and this would go over it, refuse with 409 `spend_limit`.
- 409 when nobody in the chosen list has opted in.
- When it finishes, send a `BROADCAST_DONE` notification to the creator.
- The frontend polls `/broadcasts` every 1.5 s while one is `SENDING`.

## Billing

`billing:view` to read; the limit is Owner only.

| Method | Path | Notes |
|---|---|---|
| GET | `/billing?month=YYYY-MM` | `{ month, currency, spentMinor, limitMinor, limitAction, byCategory: [{ category, messages, costMinor }], prices: [{ category, unitMinor, note }], daily: [{ date, costMinor }] }` |
| PUT | `/billing/limit` | `{ limitMinor \| null }` (null = no limit) → BillingSummary |

`category`: `AUTO_REPLY`, `STAFF_REPLY` (both free inside the 24-hour window), `FOLLOW_UP` (utility template), `BROADCAST` (marketing template), `TEMPLATE` (other templates). `limitAction` is `WARN` or `BLOCK`: **still to confirm with the founder**. Send a `SPEND_LIMIT` notification to Owner and Managers at 80% and 100%. Replies to customers never stop because of the limit.

**Connection profile (optional).** `GET /whatsapp` may add `profileName` and `profilePhotoUrl`: the WhatsApp profile of the connected number (Baileys: the account's push name and `profilePictureUrl`). The desktop sidebar shows them at the top; without them it uses the business name and initials.

## WhatsApp numbers

Needs `connection:manage`.

| Method | Path | Notes |
|---|---|---|
| GET | `/whatsapp/numbers` | `{ items: [{ id, label, phone, status, provider, connectedAt }] }`. `provider`: `BAILEYS` \| `CLOUD_API` |
| POST | `/whatsapp/numbers` | `{ label }` → new number in `DISCONNECTED`; linking uses the same QR flow as `/whatsapp` |

The existing single `/whatsapp` routes keep working for the main number.

## Add account

`POST /businesses` (above) is the "Add a business" action in the switcher: the caller becomes its Owner, and the new business appears in `/auth/me`.

## New live-update event types

`notification.created`, `scheduled.updated`, `broadcast.updated`, `sync.updated`, `contacts.updated`, `members.updated`.

## New error codes

| HTTP | `code` | When |
|---|---|---|
| 403 | `conversation_locked` | Opening a chat someone else handles without `conversation:view-locked` |
| 409 | `conversation_taken` | Taking over a chat someone else already handles |
| 409 | `conflict` | Any other "can't do that right now" case; `message` is shown to the user as is |
| 409 | `spend_limit` | A broadcast or follow-up would go over a `BLOCK` limit |
| 400 | `validation_error` | As before; `message` starts with the field name (`text: ...`) so the form can show it next to the field |

## Where the backend differs from this proposal (built Dec 2026)

Everything above is implemented. These are the places it behaves differently or adds something; the frontend should follow the backend.

- **Roles.** `roleId` is `OWNER`, `MANAGER`, `STAFF` or the id of a custom role. Custom roles are managed at `/roles` (`members:manage`); `members:manage` itself can't be given to a custom role. A pending invite appears in `GET /members` with `status: "INVITED"` and its invite id as `id` (only to people with `members:manage`); the invite id is also what you pass to `/members/:id/resend-invite`, `PATCH` and `DELETE`.
- **Caps defer, they don't cancel.** When the daily follow-up cap or a broadcast hourly/daily cap is reached, the rest wait for the next open slot. `CAP_REACHED` is therefore never set. Caps are editable at `PATCH /settings/limits` (`followUpDailyCap` needs `followup:schedule`; `broadcastHourlyCap` / `broadcastDailyCap` need `broadcast:send`); they also appear in `GET/PATCH /settings` with `stopLine`.
- **STOP line.** A follow-up or broadcast whose text has no "stop" gets the business's `stopLine` appended when it is sent. Broadcast creation still rejects text without "STOP" (400 `text: ...`).
- **Import.** `.csv`, `.xlsx` and `.vcf` only (not `.xls`; ask the user to save as `.xlsx`). A contact who opted out is never re-added to a list. A duplicate in the same file counts as a duplicate. An existing `UNKNOWN` contact imported with `messagedFirst: true` becomes `OPTED_IN`.
- **Opt-in.** A new lead from a message the customer sent is `OPTED_IN` (`optInSource: "Messaged first"`); a chat the business started from the phone is `UNKNOWN` until the customer writes. Setting a lead to `OPTED_OUT` (or the customer sending STOP) sets `optIn: OPTED_OUT`, cancels scheduled follow-ups and removes the lead from every list.
- **Sorting.** Built-in, on the server, no outside AI service: a small text classifier trained on generated conversations (`src/sync/`). Opt-out wording is a fixed rule. Confidence under 0.7 goes to `/sync/review`.
- **Sync needs a relink.** WhatsApp only shares chat history when a phone is linked, so `POST /sync` unlinks the number and shows a new QR (`GET /whatsapp` goes `WAITING_QR`); history arrives after the scan. The UI must say this before the owner starts. Only each chat's last 10 text messages are kept.
- **Costs are estimates.** Baileys messages cost nothing; `costMinor` on messages, broadcasts and `/billing` is what the same messages would cost on Meta's official API (marketing 86 naira, utility 13 naira, free inside the 24-hour window). `limitAction` is `WARN` until the founder decides; `BLOCK` is implemented (409 `spend_limit` on a new broadcast, and a running broadcast pauses).
- **Broadcast counts.** `delivered` and `read` stay 0 (the Baileys link here doesn't report receipts); `replied` counts customers who wrote within 7 days of the message.
- **Numbers.** `GET /whatsapp/numbers` lists the one main number. `POST /whatsapp/numbers` returns 409 until multiple numbers per business are built. `profileName` / `profilePhotoUrl` on `GET /whatsapp` are not returned yet.
- **New env vars.** `FRONTEND_URL`, `RESEND_API_KEY`, `EMAIL_FROM`, optional Google and VAPID keys (see `.env.example`).
