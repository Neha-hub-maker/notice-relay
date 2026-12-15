import test from 'node:test';
import assert from 'node:assert/strict';
import { isIcsCalendarText, rehearseIcsVenueChange } from '../src/rehearse-ics.mjs';

test('detects .ics calendar payloads via BEGIN:VCALENDAR', () => {
  assert.equal(isIcsCalendarText('BEGIN:VCALENDAR\r\nVERSION:2.0\r\nEND:VCALENDAR'), true);
  assert.equal(isIcsCalendarText('Venue: Studio A\nSee you there!'), false);
});

test('updates only the structured LOCATION: line in an .ics invite and preserves DESCRIPTION and CRLF', () => {
  const ics = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'BEGIN:VEVENT',
    'SUMMARY:Spring Workshop',
    'LOCATION:Studio A',
    "DESCRIPTION:Last year's workshop in Studio A filled up early.",
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');

  const result = rehearseIcsVenueChange('Studio A', 'Studio B', ics);

  assert.equal(result.format, 'ics');
  assert.equal(result.status, 'needs-update');
  assert.equal(result.originalLine, 'LOCATION:Studio A');
  assert.equal(result.updatedLine, 'LOCATION:Studio B');
  assert.deepEqual(result.lineNumbers, [5]);
  assert.equal(
    result.correctedAnnouncement,
    [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'BEGIN:VEVENT',
      'SUMMARY:Spring Workshop',
      'LOCATION:Studio B',
      "DESCRIPTION:Last year's workshop in Studio A filled up early.",
      'END:VEVENT',
      'END:VCALENDAR',
    ].join('\r\n')
  );
});

test('handles RFC 5545 parameterized LOCATION lines and escaped commas/semicolons', () => {
  const ics = [
    'BEGIN:VCALENDAR',
    'BEGIN:VEVENT',
    'LOCATION;LANGUAGE=en-US:Studio A\\, Floor 2',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');

  const result = rehearseIcsVenueChange('Studio A, Floor 2', 'Studio B, Floor 3', ics);

  assert.equal(result.status, 'needs-update');
  assert.equal(result.updatedLine, 'LOCATION;LANGUAGE=en-US:Studio B\\, Floor 3');
  assert.match(result.correctedAnnouncement, /LOCATION;LANGUAGE=en-US:Studio B\\, Floor 3/);
});

test('unfolds multi-line RFC 5545 folded LOCATION lines before comparing and updating', () => {
  const ics = [
    'BEGIN:VCALENDAR',
    'BEGIN:VEVENT',
    'LOCATION:Studio',
    '  A',
    'SUMMARY:Meetup',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');

  const result = rehearseIcsVenueChange('Studio A', 'Studio B', ics);

  assert.equal(result.status, 'needs-update');
  assert.equal(result.updatedLine, 'LOCATION:Studio B');
  assert.equal(
    result.correctedAnnouncement,
    [
      'BEGIN:VCALENDAR',
      'BEGIN:VEVENT',
      'LOCATION:Studio B',
      'SUMMARY:Meetup',
      'END:VEVENT',
      'END:VCALENDAR',
    ].join('\r\n')
  );
});

test('returns already-aligned when LOCATION matches proposed venue', () => {
  const ics = 'BEGIN:VCALENDAR\nBEGIN:VEVENT\nlocation:  studio b \nEND:VEVENT\nEND:VCALENDAR';
  const result = rehearseIcsVenueChange('Studio A', 'Studio B', ics);

  assert.equal(result.status, 'already-aligned');
  assert.equal(result.correctedAnnouncement, ics);
});

test('returns needs-review for missing, blank, duplicate, or unrecognized LOCATION lines', () => {
  const missing = 'BEGIN:VCALENDAR\nBEGIN:VEVENT\nSUMMARY:Workshop\nEND:VEVENT\nEND:VCALENDAR';
  const missingRes = rehearseIcsVenueChange('Studio A', 'Studio B', missing);
  assert.equal(missingRes.status, 'needs-review');
  assert.match(missingRes.reason, /no recognized location:/i);
  assert.equal(missingRes.correctedAnnouncement, missing);

  const blank = 'BEGIN:VCALENDAR\nBEGIN:VEVENT\nLOCATION:   \nEND:VEVENT\nEND:VCALENDAR';
  const blankRes = rehearseIcsVenueChange('Studio A', 'Studio B', blank);
  assert.equal(blankRes.status, 'needs-review');
  assert.match(blankRes.reason, /blank/i);

  const duplicate =
    'BEGIN:VCALENDAR\nBEGIN:VEVENT\nLOCATION:Studio A\nEND:VEVENT\nBEGIN:VEVENT\nLOCATION:Studio B\nEND:VEVENT\nEND:VCALENDAR';
  const dupRes = rehearseIcsVenueChange('Studio A', 'Studio B', duplicate);
  assert.equal(dupRes.status, 'needs-review');
  assert.match(dupRes.reason, /multiple location:/i);
  assert.deepEqual(dupRes.matchedLines, ['LOCATION:Studio A', 'LOCATION:Studio B']);

  const unknown = 'BEGIN:VCALENDAR\nBEGIN:VEVENT\nLOCATION:Hall C\nEND:VEVENT\nEND:VCALENDAR';
  const unknownRes = rehearseIcsVenueChange('Studio A', 'Studio B', unknown);
  assert.equal(unknownRes.status, 'needs-review');
  assert.match(unknownRes.reason, /unrecognized calendar location/i);
  assert.equal(unknownRes.correctedAnnouncement, unknown);
});

test('updates both LOCATION and existing STATUS:CONFIRMED to STATUS:CANCELLED when markCancelled is true', () => {
  const ics = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'BEGIN:VEVENT',
    'SUMMARY:Spring Workshop',
    'STATUS:CONFIRMED',
    'LOCATION:Studio A',
    "DESCRIPTION:Last year's workshop in Studio A filled up early.",
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');

  const result = rehearseIcsVenueChange('Studio A', 'Cancelled', ics, { markCancelled: true });

  assert.equal(result.status, 'needs-update');
  assert.deepEqual(result.beforeHighlightLines, [5, 6]);
  assert.deepEqual(result.afterHighlightLines, [5, 6]);
  assert.equal(
    result.correctedAnnouncement,
    [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'BEGIN:VEVENT',
      'SUMMARY:Spring Workshop',
      'STATUS:CANCELLED',
      'LOCATION:Cancelled',
      "DESCRIPTION:Last year's workshop in Studio A filled up early.",
      'END:VEVENT',
      'END:VCALENDAR',
    ].join('\r\n')
  );
});

test('inserts STATUS:CANCELLED after LOCATION when absent and preserves CRLF', () => {
  const ics = [
    'BEGIN:VCALENDAR',
    'BEGIN:VEVENT',
    'LOCATION:Studio A',
    'SUMMARY:Workshop',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');

  const result = rehearseIcsVenueChange('Studio A', 'Cancelled', ics, { markCancelled: true });

  assert.equal(result.status, 'needs-update');
  assert.deepEqual(result.beforeHighlightLines, [3]);
  assert.deepEqual(result.afterHighlightLines, [3, 4]);
  assert.equal(
    result.correctedAnnouncement,
    [
      'BEGIN:VCALENDAR',
      'BEGIN:VEVENT',
      'LOCATION:Cancelled',
      'STATUS:CANCELLED',
      'SUMMARY:Workshop',
      'END:VEVENT',
      'END:VCALENDAR',
    ].join('\r\n')
  );
});

test('handles already-aligned vs missing STATUS:CANCELLED and duplicate STATUS lines in cancel mode', () => {
  const alignedIcs = 'BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nLOCATION:Cancelled\r\nSTATUS:CANCELLED\r\nEND:VEVENT\r\nEND:VCALENDAR';
  const alignedRes = rehearseIcsVenueChange('Studio A', 'Cancelled', alignedIcs, { markCancelled: true });
  assert.equal(alignedRes.status, 'already-aligned');

  const confirmedOnly = 'BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nLOCATION:Cancelled\r\nSTATUS:CONFIRMED\r\nEND:VEVENT\r\nEND:VCALENDAR';
  const confirmedRes = rehearseIcsVenueChange('Studio A', 'Cancelled', confirmedOnly, { markCancelled: true });
  assert.equal(confirmedRes.status, 'needs-update');
  assert.match(confirmedRes.correctedAnnouncement, /STATUS:CANCELLED/);
  assert.deepEqual(confirmedRes.beforeHighlightLines, [4]);
  assert.deepEqual(confirmedRes.afterHighlightLines, [4]);

  const dupStatus = 'BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nLOCATION:Studio A\r\nSTATUS:CONFIRMED\r\nSTATUS:TENTATIVE\r\nEND:VEVENT\r\nEND:VCALENDAR';
  const dupRes = rehearseIcsVenueChange('Studio A', 'Cancelled', dupStatus, { markCancelled: true });
  assert.equal(dupRes.status, 'needs-review');
  assert.match(dupRes.reason, /multiple status:/i);
  assert.equal(dupRes.correctedAnnouncement, dupStatus);
});

test('surfaces untouchedMentions when old venue appears in .ics DESCRIPTION prose', () => {
  const ics = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'BEGIN:VEVENT',
    'SUMMARY:Spring Workshop',
    'LOCATION:Studio A',
    "DESCRIPTION:Bring a notebook. Last year's workshop in Studio A filled up early.",
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');

  const result = rehearseIcsVenueChange('Studio A', 'Studio B', ics);
  assert.equal(result.status, 'needs-update');
  assert.deepEqual(result.untouchedMentions, [
    {
      lineNumber: 6,
      line: "DESCRIPTION:Bring a notebook. Last year's workshop in Studio A filled up early.",
      venue: 'Studio A',
      note: 'Line 6 mentions Studio A in prose — intentionally left unchanged.',
    },
  ]);
});
