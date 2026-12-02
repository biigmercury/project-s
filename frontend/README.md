# Skillboost Platform — Frontend

Dashboard for the WhatsApp Business Automation Platform: leads and
conversations, keyword auto-replies (the business's own approved replies,
nothing generated), human takeover, manual follow-ups, the reply library and
basic summaries. MVP sprint 25 Nov – 4 Dec 2026. Lives in `frontend/` of the
project-s repo; the API is `backend/` (see `backend/API.md`).

**Stack:** Next.js 16 (App Router, Cache Components) · React 19 · TypeScript
(strict) · Tailwind CSS v4 · TanStack Query · lucide-react · Poppins.

## Run it

```bash
npm install
cp .env.example .env.local   # mock data by default
npm run dev                  # http://localhost:3000
```

Against the real backend: run the API (`npm run dev:api` in `backend/`, port
4000, with `CORS_ORIGIN=http://localhost:3000`), then set in `.env.local`:

```
NEXT_PUBLIC_API_MODE=http
NEXT_PUBLIC_API_BASE_URL=http://localhost:4000
```

Checks: `npx tsc --noEmit` · `npm run lint` · `npm test` · `npm run build`

## Tests

- **Unit (Vitest):** `npm test` (or `npm run test:watch`). Pure logic next to
  the code it tests (`*.test.ts`): card tone, URL filters, follow-up grouping
  and actions, follow-up presets, waiting-time wording, the sign-in redirect
  guard. Builders shaped like API responses live in `src/test/`.
- **End-to-end (Playwright):** `npm run test:e2e`. Builds the app and serves it
  on port 3100 in mock mode, so it runs alongside `npm run dev`. Covers human
  takeover (take over → reply → resume auto-reply) and password sign-in with a
  return path. Locally it uses the installed Microsoft Edge; on CI run
  `npx playwright install chromium` first.

## Mock mode

With `NEXT_PUBLIC_API_MODE=mock` the app runs on an in-memory copy of the
backend: same endpoints, shapes, rules and error messages, the same keyword
matcher (`src/lib/domain/matcher.ts`, copied from the backend), and Skillboost
data with the founder's five course replies. Data resets on reload; the
signed-in user doesn't.

**Sign in:** `amara@example.com` (owner of Skillboost), `tunde@example.com`
(staff) or `chidi@example.com` (owner of the isolation test business), password
`skillboost1`.

The flask button (bottom-left) opens **Mock controls**:

- switch user without signing in again
- send a message as a customer: course keywords get their reply, "hi" or
  anything unknown gets the welcome menu, "agent" / "payment" / "I have paid"
  hand off, "stop" opts out
- "scan" the WhatsApp QR code after pressing Connect in Settings
- force the next request or outbound send to fail; adjust latency
- reset data

## Structure

```
src/
  app/sign-in/               email + password sign-in (outside the app shell)
  app/(app)/                 routes behind the app shell
    dashboard/               leads & conversations (FR-08, 12, 13)
    conversations/[id]/      conversation + human takeover (FR-09, 10)
    follow-ups/              follow-up queue, grouped by due day (FR-11)
    replies/                 reply library, welcome/hand-off messages, tester (FR-03, 18)
    insights/                stats and unmatched messages (FR-17)
    settings/                WhatsApp connection and auto-reply settings (FR-04)
    error.tsx                fallback for unexpected errors inside the shell
  app/not-found.tsx          branded 404 for unknown URLs
  components/
    ui/                      buttons, fields, dialog, empty/error states
    shell/                   nav rail, bottom nav, workspace switcher
    leads/                   lead card, filters, attention banner
    conversation/            timeline, bubbles, takeover bar, composer, lead panel
    dev/                     mock-only controls
  features/                  data hooks (queries & mutations), no markup
  lib/
    api/                     DTOs, ApiClient contract, http + mock clients
    domain/                  lead status rules, card tone, limits
    session/                 session/workspace context, role permissions
  test/                      unit-test builders
e2e/                         Playwright specs
docs/api-contract.md         how screens use backend/API.md, open questions
```

## Look and feel

Brand colours are lime, white and black; red is only an alert accent. Light is
the default theme, on a soft lime-tinted gradient; **Dark mode** is a switch in
the account menu (saved per browser, applied before first paint). Font: Poppins,
self-hosted via `@fontsource/poppins`.

## Dashboard rows and cards

Conversations are grouped into one row per `state` from the backend, most
urgent first; each row scrolls sideways (swipe on phones, arrows on desktop).
Cards are always dark: black, a thin "steam" haze, then the state's accent in
the bottom-right corner. The notch holds the state icon.

| Row (`state`) | Accent | Meaning |
|---|---|---|
| Needs a person (`NEEDS_PERSON`) | red | auto-reply handed off; nobody has taken over |
| Person handling (`PERSON_HANDLING`) | white / steel | a team member took over |
| Auto-replying (`AUTO_REPLYING`) | soft lime | approved replies go out automatically |
| Converted (`CONVERTED`) | lime | lead marked Converted |
| Lost / opted out (`LOST`) | none | lead Lost or Opted-out |
| Closed (`CLOSED`) | none | conversation closed |

"Needs a person" takes precedence over every other state. Each card also shows
a text label and icon, so colour is never the only signal. Red cards show how
long the customer has waited ("Waiting 14 min") instead of the clock time.
Lead photos come from `lead.avatarUrl` (initials when missing); mock mode uses
free Unsplash portraits in `public/avatars/` (see `CREDITS.md` there).

## Phones

On narrow screens the dashboard shows only search and a **Filters** button;
owner, date and status open in a bottom sheet, and active
filters appear as removable chips. Export becomes an icon button.
