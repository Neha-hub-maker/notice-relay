# Notice Relay

Notice Relay helps event organizers rehearse a venue change — or last-minute venue cancellation — across flyers, `.ics` calendar invites, reminder emails, registration pages, and group chats before publishing updates.

Instead of letting search-and-replace or an LLM blindly rewrite announcements, Notice Relay runs a 100% deterministic comparison engine that shows which channels **Need update**, which are **Already aligned**, and which **Need review**, flags untouched prose mentions explicitly, and tracks your rollout all the way to a copyable co-organizer handoff report.

## Screenshots

### All 3 outcomes, untouched prose callouts, and rollout progress (`Studio A → B`)
![Notice Relay proofsheet showing Needs update, Already aligned, Needs review, untouched prose mention callout, and rollout progress](docs/screenshots/outcomes-proofsheet.png)

### Mistake-prevention guardrails (`Conflicting / duplicates`)
![Notice Relay catching mixed-label conflicts, multi-event .ics invites, blank venue lines, and unrecognized venues without auto-editing](docs/screenshots/conflict-guardrails.png)

## Requirements

- Node.js 22 or newer
- npm

Zero external npm packages, paid services, or API keys are required.

## Quick start

Start the local web server:

```sh
npm start
```

The server listens on `PORT` (`3000` by default, bound to `0.0.0.0`) and serves the frontend, `POST /api/check`, `GET /api/health`, and the `/mcp/tools` agent hook.

Run the built-in Node.js test suite (unit tests for plain text, `.ics` invites, rollout state, HTTP server, `/mcp/tools`, and Vercel adapters):

```sh
npm test
```

## Demo walkthrough (first 30 seconds)

Pick any of the four built-in sample pills in **Rehearsal setup** and select **Rehearse change**:

1. **Studio A → B** (all 3 outcomes + `.ics` + untouched prose):
   - **Flyer caption** (`Social` → **Needs update**): updates only `Venue: Studio A` → `Venue: Studio B` and explicitly surfaces **Other mentions (left untouched)** for `"Line 3 mentions Studio A in prose — intentionally left unchanged."`
   - **Calendar invite (.ics)** (`Calendar` → **Needs update**): updates only RFC 5545 `LOCATION:Studio A` → `LOCATION:Studio B` while keeping `DESCRIPTION:` and CRLF endings intact, offering **Download updated .ics** and **Open channel ↗** right next to **Copy corrected text**.
   - **Reminder email** (`Email` → **Already aligned**): recognizes `Location: Studio B` and starts marked done in the Rollout Checklist.
   - **Registration page** (`Registration page` → **Needs review**): flags `"Same room as last week."` with no recognized venue line and preserves text as written.
2. **Conflicting / duplicates** (mistake-prevention showcase):
   - Demonstrates mixed-label conflicts (`Venue: Studio A` + `Location: Studio B`), multi-event `.ics` invites, a blank `Where:` line with a prose mention of `Studio A`, and an unrecognized 3rd venue (`Hall C`) — all held safely in **Needs review** with exact line evidence.
3. **Venue cancelled (.ics)** (`Cancel` mode):
   - Switches to **Venue cancelled / moved online**, defaults blank replacements to `Cancelled`, and updates/inserts RFC 5545 `STATUS:CANCELLED` alongside `LOCATION:Cancelled` in `.ics` invites.
4. **Moved online (Zoom)** (`Cancel` mode, event still active):
   - Updates `Venue:`, `Location:`, `Where:`, and `.ics` `LOCATION:` to `Online (Zoom)` while keeping `STATUS:CONFIRMED` intact.

### Finishing the rollout
- **Already aligned** channels start done.
- **Needs update** channels move **Ready to copy → Copied → Marked published** (persisting **Copied** after copying text or downloading `.ics`).
- **Needs review** channels can be marked **Reviewed manually**.
- Click **Copy handoff report** to copy a clean plain-text/Markdown update for a co-organizer chat.

## Outcome rules

| Outcome | Rule in v1 |
| --- | --- |
| **Needs update** | Exactly one recognized explicit label (`Venue:`, `Location:`, or `Where:` in plain text, or `LOCATION:` in `.ics` invites) matches the current venue (ignoring case and outer whitespace). Previews a change to that venue value only and surfaces any prose mentions of the old venue as **Other mentions (left untouched)**. |
| **Already aligned** | Exactly one recognized venue line already matches the proposed venue (and `STATUS:CANCELLED` when enabled in cancel mode). |
| **Needs review** | No recognized venue line, duplicate lines across any recognized label, a blank value, or a value matching neither venue. Surfaces any prose mentions of the old venue while leaving the source untouched. |

Blank current/proposed venues or equivalent current and proposed venues are rejected (in **Venue cancelled / moved online** mode, a blank replacement defaults to `Cancelled`).

## Agent-ready surface (`/mcp/tools`)

Because [`rehearseVenueBatch`](src/rehearse-batch.mjs) is decoupled from the UI, Notice Relay exposes a thin deterministic tool surface so AI assistants can rehearse venue edits safely and hand back a human-review proofsheet instead of rewriting announcements blindly:

- `GET /mcp/tools` — returns the JSON tool manifest and input schema for `rehearse_venue_change` (`readOnlyHint: true`, `destructiveHint: false`).
- `POST /mcp/tools/rehearse_venue_change` — runs the deterministic checker on 1–6 sources and returns `{ tool, humanReviewRequired: true, proofsheet }`.

## Deployment

- **Vercel:** Ready out of the box via [`vercel.json`](vercel.json) (`outputDirectory: "public"`) and zero-dependency Node.js serverless adapters in [`api/check.mjs`](api/check.mjs), [`api/health.mjs`](api/health.mjs), and [`api/mcp-tools.mjs`](api/mcp-tools.mjs). Connect the repository on Vercel and push to `main`.
- **Render / Railway / Fly.io:** Point the service at `npm start` (`node src/server.mjs`). The server already reads `process.env.PORT`, binds `0.0.0.0`, and needs no build step or external dependencies.

## Known limitations (v1)

- **Explicit allowlist labels only (`Venue:`, `Location:`, `Where:`, and `.ics` `LOCATION:`):** v1 only updates lines beginning with one of those case-insensitive labels (with optional leading spaces). Prose mentions of the old venue are surfaced under **Other mentions (left untouched)** rather than edited automatically.
- **Venue changes and cancellations only:** Date, time, and link comparisons are not included in v1.
- **Manual review and publishing:** Notice Relay prepares copyable previews, downloadable `.ics` invites, and rollout handoff notes rather than publishing edits directly to external platforms.
- **1 to 6 sources per check:** Each rehearsal accepts between one and six named announcements (for example: flyer, calendar invite, email, registration page, group chat, and social post).
