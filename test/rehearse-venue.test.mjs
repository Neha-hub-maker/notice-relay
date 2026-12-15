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
