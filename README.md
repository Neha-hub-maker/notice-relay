# Notice Relay

Notice Relay helps event organizers rehearse a venue change before updating a flyer, reminder email, or registration page. It checks each pasted announcement against the current and proposed venues, flags which items need an update, which are already aligned, and which require manual review, and generates a copyable correction without altering unrelated text.

## Requirements

- Node.js 22 or newer
- npm

No external npm packages, paid services, or API keys are required.

## Quick start

Start the local web server:

```sh
npm start
```

The server listens on port `3000` by default (override with `PORT=<port> npm start`) and serves the frontend along with `POST /api/check`.

Run the built-in Node.js test suite (single-announcement logic + HTTP API integration tests):

```sh
npm test
```

## Demo walkthrough

1. Open the app and select **Try a sample**. This fills a `Studio A` → `Studio B` venue change with three announcements:
   - **Flyer caption** — includes `Venue: Studio A` plus a separate sentence mentioning last year's workshop in `Studio A`.
   - **Reminder email** — already includes `Venue: Studio B`.
   - **Registration page** — says `Same room as last week.` with no `Venue:` line.
2. Select **Rehearse change** to send the announcements to `POST /api/check`.
3. Inspect all three outcomes in the proofsheet:
   - **Flyer caption → Needs update:** shows `Line 2: Venue: Studio A` as evidence, displays an exact line-by-line **Before / After** preview updating only the `Venue:` line while leaving `"Last year's workshop in Studio A..."` untouched, and provides a **Copy corrected text** button.
   - **Reminder email → Already aligned:** confirms `Venue: Studio B` already matches the proposed venue.
   - **Registration page → Needs review:** explains that no recognized `Venue:` line was found and preserves the text as written.
4. Select **Copy corrected text** on **Flyer caption** to copy the updated announcement for review and publishing.
5. Edit any venue or announcement field to confirm previous results clear automatically until you select **Rehearse change** again.

## Outcome rules

| Outcome | Rule in v1 |
| --- | --- |
| **Needs update** | Exactly one recognized `Venue:` line matches the current venue (ignoring case and outer whitespace). Previews a change to that venue value only. |
| **Already aligned** | Exactly one recognized `Venue:` line matches the proposed venue. |
| **Needs review** | No recognized `Venue:` line, duplicate `Venue:` lines, a blank value, or a value matching neither venue. Leaves the announcement as written. |

Blank current/proposed venues or equivalent current and proposed venues are rejected.

## Known limitations (v1)

- **Labeled `Venue:` lines only:** v1 only recognizes lines that begin with a case-insensitive `Venue:` label (with optional leading spaces). Unlabeled references such as `"Same room as last week."` or prose mentions of the old venue are intentionally flagged as **Needs review** or left untouched rather than guessed.
- **Venue changes only:** Date, time, and link comparisons are not included in v1.
- **Manual review and publishing:** Notice Relay prepares copyable previews and does not publish edits directly to external platforms.
- **1 to 3 sources per check:** Each rehearsal accepts between one and three named announcements.
