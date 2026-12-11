# Notice Relay

Notice Relay helps event organizers rehearse a venue change before updating a flyer, reminder email, or registration page. It shows which announcements still name the old venue, which already match the proposed venue, and which need manual review.

This repository is at the setup stage. The workflow below describes the planned first release.

## First release

1. Enter the current and proposed venue.
2. Paste one to three announcements and give each a source name.
3. Select **Rehearse change**.
4. Review the evidence for each result. Copy corrected text when the checker finds one unambiguous venue line.

### Example

An organizer plans to move a workshop from Studio A to Studio B.

| Source | Text | Expected result |
| --- | --- | --- |
| Flyer caption | `Venue: Studio A` | **Needs update.** Preview `Venue: Studio B` and preserve the rest of the caption. |
| Reminder email | `Venue: Studio B` | **Already aligned.** |
| Registration page | `Same room as last week` | **Needs review.** The organizer resolves the ambiguity. |

The first release uses pasted text with a `Venue:` line. The organizer reviews and publishes any change. Date and time comparisons can follow after the venue workflow is tested.

## Build plan

1. Write and test a plain JavaScript function for one announcement. Cover the three cases above, duplicate venue lines, and a venue name mentioned elsewhere in the same text.
2. Expose the comparison through a small Node.js endpoint and test its request and response.
3. Add a browser form and a **Try a sample** button. Show the exact evidence and a copyable correction.
4. Test the full flow, watch an organizer use it, and record what changed after the test.

## Environment

Use Node.js 22 or newer, npm, and Git. The planned frontend uses HTML, CSS, and JavaScript. The first comparison tests can use the built-in Node.js test runner. Run the environment checks below in the remote terminal:

```sh
node --version
npm --version
git --version
```
