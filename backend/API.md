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

Use `businesses` for the workspace switcher and `role` (`OWNER` / `STAFF`) for the role badge.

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
| GET | `/whatsapp` | `{ status, phone, connectedAt, lastError, qr }`. `qr` is an image data URL while `status` is `WAITING_QR` |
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
