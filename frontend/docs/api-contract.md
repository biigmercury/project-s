# API contract: frontend notes

The contract is **`backend/API.md`** in the project-s repo (and the backend's
serializers). The frontend mirrors it in `src/lib/api/types.ts` (shapes) and
`src/lib/api/contract.ts` (one method per endpoint). The mock client
(`src/lib/api/mock/`) implements the same endpoints with the same rules and
error messages, so `NEXT_PUBLIC_API_MODE=http` is the only switch needed.

The v2 (PRD v4) endpoints the frontend already calls are written up in
`backend/API.md` under **v2 additions (proposed)**. Until the backend ships
them, run with `NEXT_PUBLIC_API_MODE=mock`.

This file only records what the frontend adds on top, and questions for the
Lead Developer (Borokinni) / PO.

## How the frontend uses the API

| Screen | Endpoints |
|---|---|
| Sign-in, account menu | `POST /auth/login`, `GET /auth/me`, `POST /auth/logout`, `PATCH /auth/me`, `POST /auth/change-password` |
| Dashboard | `GET /conversations` (rows by `state`), `GET /conversations/summary` (status-pill counts), `GET /conversations?state=NEEDS_PERSON` (banner, nav badge, longest wait) |
| Conversation | `GET /conversations/:id`, `take-over`, `resume`, `close`, `reopen`, `messages`, `messages/:id/retry`, `PATCH /leads/:id`, `DELETE /leads/:id` |
| Follow-ups | `GET /leads/follow-ups[?assignee=me]`, `PATCH /leads/:id` (Done, +1 day) |
| Export | `GET /leads/export.csv?status=…&includeMessages=…` |
| Replies | `GET/POST /replies`, `PATCH/DELETE /replies/:id`, `PUT /replies/order`, `POST /replies/test`, `PATCH /settings` (welcome menu intro, hand-off message) |
| Settings | `GET/PATCH /settings`, `GET /whatsapp`, `POST /whatsapp/connect|disconnect|reconnect` |
| Insights | `GET /stats?period=today|7d|30d`, `GET /stats/unmatched` |
| Live updates | `GET /events` (SSE); polling stays on as a fallback |

## Frontend behaviour worth knowing

- **F1. Session:** requests send `credentials: "include"`. The backend's
  `CORS_ORIGIN` must list the dashboard origin (`http://localhost:3000` in dev).
- **F2. Follow-up "Done"** sends `status: ENGAGED` (the backend clears the due
  date when a lead leaves Follow-up). **+1 day** moves `followUpDueAt` a day
  later, counting from now if overdue. Both offer Undo.
- **F3. Waiting time** on "needs a person" cards, the banner and the takeover
  bar counts from `conversation.modeChangedAt`.
- **F4. Unsent replies:** if `POST /messages` fails before the server accepts it
  (network error, 409), the text stays in a local outbox with Retry / Discard.
  Accepted messages follow `sendState` PENDING → SENT / FAILED (retry via the API).
- **F5. Validation:** 400 messages in the form `field: message` are shown next
  to that field; 409 keyword conflicts show on the reply's keywords.
- **F6. Lead photos:** `Lead.avatarUrl` is a frontend-only optional field for now
  (mock data has photos); without it avatars show initials.

## Open questions

1. **Lead photos:** can the backend store or proxy the customer's WhatsApp
   profile photo and return `lead.avatarUrl` (null when none)? WhatsApp's own
   photo links expire, so they shouldn't be passed through as-is.
2. **Course filter (FR-13):** the PRD asks to filter by "course asked about".
   Could `GET /conversations` accept `interest=<reply title>`? Not built yet.
3. **Opted-out leads:** the composer warns, and the backend returns 409 for
   manual replies to opted-out customers. Confirm that's the intended rule (PO).
4. **Who can resume:** the API lets any member resume or take over from a
   teammate (the UI asks for confirmation). Confirm (PO).
5. **Follow-up "Done"** moves a lead back to Engaged (F2). Right status, or
   should Done ask? (PO)
6. **Export of the filtered view:** the dashboard can filter by owner, search
   and time, but export only supports `status` or `ids`. Fine for the MVP, or
   should export accept the same filters as `/conversations`?
7. **Members screen:** the API supports adding members, roles and password
   resets; the PRD's screen list doesn't include it. In scope for this sprint? (PO)
