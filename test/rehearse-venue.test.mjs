import test from 'node:test';
import assert from 'node:assert/strict';
import { rehearseVenueChange } from '../src/rehearse-venue.mjs';

test('returns needs-update and changes only the Venue: line while preserving unrelated mentions', () => {
  const announcement = [
    'Spring Design Workshop',
    'Venue: Studio A',
    "Last year's event was in Studio A, and doors still open at 6 PM.",
  ].join('\n');

  const result = rehearseVenueChange('Studio A', 'Studio B', announcement);

  assert.equal(result.status, 'needs-update');
  assert.equal(result.originalLine, 'Venue: Studio A');
  assert.equal(result.updatedLine, 'Venue: Studio B');
  assert.deepEqual(result.matchedLines, ['Venue: Studio A']);
  assert.deepEqual(result.lineNumbers, [2]);
  assert.equal(
    result.correctedAnnouncement,
    [
      'Spring Design Workshop',
      'Venue: Studio B',
      "Last year's event was in Studio A, and doors still open at 6 PM.",
    ].join('\n')
  );
});

test('matches Venue: label and venue values without regard to case or surrounding spaces', () => {
  const announcement = [
    'Reminder Email',
    '  vEnUe:   studio a  ',
    'Please arrive 10 minutes early.',
  ].join('\n');

  const result = rehearseVenueChange('  STUDIO A ', '  Studio B  ', announcement);

  assert.equal(result.status, 'needs-update');
  assert.equal(result.originalLine, '  vEnUe:   studio a  ');
  assert.equal(result.updatedLine, '  vEnUe:   Studio B  ');
  assert.equal(
    result.correctedAnnouncement,
    [
      'Reminder Email',
      '  vEnUe:   Studio B  ',
      'Please arrive 10 minutes early.',
    ].join('\n')
  );
});

test('preserves CRLF line endings when generating correctedAnnouncement', () => {
  const announcement = 'Workshop\r\nVenue: Studio A\r\nSee you there!\r\n';

  const result = rehearseVenueChange('Studio A', 'Studio B', announcement);

  assert.equal(result.status, 'needs-update');
  assert.equal(
    result.correctedAnnouncement,
    'Workshop\r\nVenue: Studio B\r\nSee you there!\r\n'
  );
});

test('returns already-aligned when the single Venue: line matches the proposed venue', () => {
  const announcement = [
    'Reminder Email',
    'venue:   studio b  ',
    'Refreshments will be served.',
  ].join('\n');

  const result = rehearseVenueChange('Studio A', 'Studio B', announcement);

  assert.equal(result.status, 'already-aligned');
  assert.equal(result.originalLine, 'venue:   studio b  ');
  assert.equal(result.correctedAnnouncement, announcement);
});

test('returns needs-review when no Venue: line is present', () => {
  const announcement = 'Same room as last week.\nBring your laptop.';

  const result = rehearseVenueChange('Studio A', 'Studio B', announcement);

  assert.equal(result.status, 'needs-review');
  assert.match(result.reason, /no recognized venue:/i);
  assert.deepEqual(result.matchedLines, []);
  assert.equal(result.correctedAnnouncement, announcement);
});

test('returns needs-review when the Venue: line value is blank', () => {
  const announcement = 'Flyer Draft\nVenue:   \nCheck back soon.';

  const result = rehearseVenueChange('Studio A', 'Studio B', announcement);

  assert.equal(result.status, 'needs-review');
  assert.match(result.reason, /blank/i);
  assert.equal(result.originalLine, 'Venue:   ');
  assert.deepEqual(result.matchedLines, ['Venue:   ']);
  assert.equal(result.correctedAnnouncement, announcement);
});

test('returns needs-review when multiple Venue: lines appear', () => {
  const announcement = [
    'Community Meetup',
    'Venue: Studio A',
    'Updated note below:',
    'Venue: Studio B',
  ].join('\n');

  const result = rehearseVenueChange('Studio A', 'Studio B', announcement);

  assert.equal(result.status, 'needs-review');
  assert.match(result.reason, /multiple venue:/i);
  assert.deepEqual(result.matchedLines, ['Venue: Studio A', 'Venue: Studio B']);
  assert.deepEqual(result.lineNumbers, [2, 4]);
  assert.equal(result.correctedAnnouncement, announcement);
});

test('returns needs-review when multiple identical Venue: lines appear', () => {
  const announcement = 'Venue: Studio A\nDetails\nVenue: Studio A';

  const result = rehearseVenueChange('Studio A', 'Studio B', announcement);

  assert.equal(result.status, 'needs-review');
  assert.match(result.reason, /multiple venue:/i);
  assert.deepEqual(result.matchedLines, ['Venue: Studio A', 'Venue: Studio A']);
  assert.equal(result.correctedAnnouncement, announcement);
});

test('returns needs-review when the Venue: line has an unrecognized venue', () => {
  const announcement = 'Registration Page\nVenue: Hall C\nLimited seats.';

  const result = rehearseVenueChange('Studio A', 'Studio B', announcement);

  assert.equal(result.status, 'needs-review');
  assert.match(result.reason, /unrecognized venue/i);
  assert.equal(result.originalLine, 'Venue: Hall C');
  assert.equal(result.detectedVenue, 'Hall C');
  assert.equal(result.correctedAnnouncement, announcement);
});

test('rejects blank or equivalent current and proposed venues', () => {
  assert.throws(
    () => rehearseVenueChange('', 'Studio B', 'Venue: Studio A'),
    /current venue/i
  );
  assert.throws(
    () => rehearseVenueChange('   ', 'Studio B', 'Venue: Studio A'),
    /current venue/i
  );
  assert.throws(
    () => rehearseVenueChange('Studio A', '', 'Venue: Studio A'),
    /proposed venue/i
  );
  assert.throws(
    () => rehearseVenueChange('Studio A', '   ', 'Venue: Studio A'),
    /proposed venue/i
  );
  assert.throws(
    () => rehearseVenueChange('Studio A', '  studio a  ', 'Venue: Studio A'),
    /differ/i
  );
  assert.throws(
    () => rehearseVenueChange('Studio A', 'Studio B', null),
    /announcement/i
  );
});

test('surfaces untouchedMentions evidence for prose mentions across needs-update, already-aligned, and needs-review', () => {
  const flyer = [
    'Spring Community Workshop',
    'Venue: Studio A',
    "Last year's workshop in Studio A filled up early.",
    'Studio AB is across the street and parking is free.',
  ].join('\n');

  const flyerRes = rehearseVenueChange('Studio A', 'Studio B', flyer);
  assert.equal(flyerRes.status, 'needs-update');
  assert.deepEqual(flyerRes.untouchedMentions, [
    {
      lineNumber: 3,
      line: "Last year's workshop in Studio A filled up early.",
      venue: 'Studio A',
      note: 'Line 3 mentions Studio A in prose — intentionally left unchanged.',
    },
  ]);

  const proseOnly = 'Join us at Studio A on Saturday at 6 PM!';
  const reviewRes = rehearseVenueChange('Studio A', 'Studio B', proseOnly);
  assert.equal(reviewRes.status, 'needs-review');
  assert.equal(reviewRes.correctedAnnouncement, proseOnly);
  assert.deepEqual(reviewRes.untouchedMentions, [
    {
      lineNumber: 1,
      line: proseOnly,
      venue: 'Studio A',
      note: 'Line 1 mentions Studio A in prose — intentionally left unchanged.',
    },
  ]);
});

test('supports explicit Location: and Where: labels safely and flags duplicates across mixed labels', () => {
  const lumaCopy = 'Community Demo Night\nLocation: Studio A\nRSVP on Luma.';
  const lumaRes = rehearseVenueChange('Studio A', 'Studio B', lumaCopy);
  assert.equal(lumaRes.status, 'needs-update');
  assert.equal(lumaRes.originalLine, 'Location: Studio A');
  assert.equal(lumaRes.updatedLine, 'Location: Studio B');
  assert.equal(lumaRes.correctedAnnouncement, 'Community Demo Night\nLocation: Studio B\nRSVP on Luma.');

  const emailCopy = 'Hi all,\n  where:   studio b \nSee you soon!';
  const emailRes = rehearseVenueChange('Studio A', 'Studio B', emailCopy);
  assert.equal(emailRes.status, 'already-aligned');
  assert.equal(emailRes.originalLine, '  where:   studio b ');

  const mixedDup = 'Venue: Studio A\nLocation: Studio B';
  const dupRes = rehearseVenueChange('Studio A', 'Studio B', mixedDup);
  assert.equal(dupRes.status, 'needs-review');
  assert.match(dupRes.reason, /multiple venue:/i);
  assert.deepEqual(dupRes.matchedLines, ['Venue: Studio A', 'Location: Studio B']);

  const unsupportedLabel = 'Meeting place: Studio A';
  const unsupportedRes = rehearseVenueChange('Studio A', 'Studio B', unsupportedLabel);
  assert.equal(unsupportedRes.status, 'needs-review');
  assert.equal(unsupportedRes.untouchedMentions.length, 1);
  assert.equal(
    unsupportedRes.untouchedMentions[0].note,
    'Line 1 mentions Studio A in prose — intentionally left unchanged.'
  );
});
