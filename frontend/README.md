# AI Business Automation Platform — Frontend

Dashboard for managing WhatsApp leads and conversations, AI handoffs and
manual follow-ups. MVP sprint 25 Nov – 4 Dec 2026.

**Stack:** Next.js 16 (App Router, Cache Components) · React 19 · TypeScript
(strict) · Tailwind CSS v4 · TanStack Query · lucide-react.

## Run it

```bash
npm install
cp .env.example .env.local   # defaults to mock data
npm run dev                  # http://localhost:3000
```

Checks: `npx tsc --noEmit` · `npm run lint` · `npm test` · `npm run build`

## Tests

- **Unit (Vitest):** `npm test` (or `npm run test:watch`). Covers the pure logic
  next to the code it tests (`*.test.ts`): card tone, URL filters, follow-up
  grouping, CSV export and the sign-in redirect guard. Builders live in `src/test/`.
- **End-to-end (Playwright):** `npm run test:e2e`. Builds the app and serves it
  on port 3100 in mock mode, so it runs alongside `npm run dev`. Covers human
  takeover (take over → reply → resume AI) and sign-in with a return path.
  Locally it uses the installed Microsoft Edge; on CI run
  `npx playwright install chromium` first.

## Mock mode

With `NEXT_PUBLIC_API_MODE=mock` the app runs on an in-memory backend that
follows the API contract (tenant checks, validation, async delivery states).
**Sign-in (mock):** go to `/sign-in`, enter `amara@example.com`, `tunde@example.com`
or `chidi@example.com`, then press **Open the sign-in link** (no email is sent).
Any other address signs in with no workspace. Sign out from the avatar menu
(top right). Signed-in/out state survives a reload; the rest of the data resets.

The flask button (bottom-left) opens **Mock controls**:

- switch user: Amara (Owner of Glow, Staff of Kola), Tunde (Staff), Chidi (Owner of Kola)
- send a customer message: mentioning payment/refund/allergy makes the AI hand off
- force the next request or outbound send to fail; adjust latency
- reset data

Set `NEXT_PUBLIC_API_MODE=http` to call the real API instead.

## Structure

```
src/
  app/sign-in/               magic-link sign-in (outside the app shell)
  app/(app)/                 routes behind the app shell
    dashboard/               leads & conversations (FR-08, 12, 13)
    conversations/[id]/      conversation + human takeover (FR-09, 10)
    follow-ups/              follow-up queue, grouped by due day (FR-11)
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
docs/api-contract.md         assumptions to confirm with the Lead Developer
```

## Look and feel

Brand colours are lime, white and black; red is only an alert accent. Light is
the default theme, on a soft lime-tinted gradient; **Dark mode** is a switch in
the account menu (saved per browser, applied before first paint). Font: Poppins,
self-hosted via `@fontsource/poppins`.

## Dashboard rows and cards

Leads are grouped into one row per conversation state, most urgent first; each
row scrolls sideways (swipe on phones, arrows on desktop). Cards are always
dark: black, a thin "steam" haze, then the state's accent in the bottom-right
corner. The notch holds the state icon.

| Row | Accent | Rule |
|---|---|---|
| Needs a person | red | `isAutomationPaused && pausedBy === null` |
| Person handling | white / steel | paused with `pausedBy` set |
| AI replying | soft lime | default |
| Converted | lime | `status === CONVERTED` |
| Lost / opted out | none | `LOST` or `OPTED_OUT` |

"Needs a person" takes precedence over every other state. Each card also shows
a text label and icon, so colour is never the only signal. Red cards show how
long the customer has waited ("Waiting 14 min") instead of the clock time.
Lead photos come from `lead.avatarUrl` (initials when missing); mock mode uses
free Unsplash portraits in `public/avatars/` (see `CREDITS.md` there).

## Phones

On narrow screens the dashboard shows only search and a **Filters** button;
owner, date and status open in a bottom sheet, and active
filters appear as removable chips. Export becomes an icon button.
