import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ROLLOUT_STATES,
  createInitialRolloutState,
  isRolloutDone,
  markSourceCopied,
  toggleSourcePublished,
  toggleSourceReviewed,
  summarizeRollout,
  formatHandoffOneLiner,
  formatHandoffReport,
} from '../public/rollout.js';

const SAMPLE_REPORT = {
  currentVenue: 'Studio A',
  proposedVenue: 'Studio B',
  results: [
    { id: 1, name: 'Flyer caption', status: 'needs-update' },
    { id: 2, name: 'Reminder email', status: 'already-aligned' },
    { id: 3, name: 'Registration page', status: 'needs-review' },
  ],
};

test('initializes Already aligned as done, Needs update as ready-to-copy, and Needs review as pending', () => {
  const map = createInitialRolloutState(SAMPLE_REPORT.results);

  assert.equal(map.get(1).state, ROLLOUT_STATES.READY_TO_COPY);
  assert.equal(isRolloutDone(map.get(1)), false);

  assert.equal(map.get(2).state, ROLLOUT_STATES.ALREADY_ALIGNED);
  assert.equal(isRolloutDone(map.get(2)), true);

  assert.equal(map.get(3).state, ROLLOUT_STATES.NEEDS_REVIEW);
  assert.equal(isRolloutDone(map.get(3)), false);

  assert.deepEqual(summarizeRollout(SAMPLE_REPORT.results, map), {
    total: 3,
    done: 1,
    remaining: 2,
    copiedPending: 0,
    percent: 33,
    allDone: false,
  });
});

test('tracks Needs update progression Ready to copy -> Copied -> Marked published and undo cleanly', () => {
  const map = createInitialRolloutState(SAMPLE_REPORT.results);

  // Copy moves ready-to-copy -> copied
  map.set(1, markSourceCopied(map.get(1)));
  assert.equal(map.get(1).state, ROLLOUT_STATES.COPIED);
  assert.equal(map.get(1).hasCopied, true);
  assert.equal(summarizeRollout(SAMPLE_REPORT.results, map).copiedPending, 1);
  assert.equal(summarizeRollout(SAMPLE_REPORT.results, map).done, 1);

  // Mark published moves copied -> published (done)
  map.set(1, toggleSourcePublished(map.get(1)));
  assert.equal(map.get(1).state, ROLLOUT_STATES.PUBLISHED);
  assert.equal(isRolloutDone(map.get(1)), true);
  assert.equal(summarizeRollout(SAMPLE_REPORT.results, map).done, 2);
  assert.equal(summarizeRollout(SAMPLE_REPORT.results, map).copiedPending, 0);

  // Re-copying an already-published source keeps it published
  map.set(1, markSourceCopied(map.get(1)));
  assert.equal(map.get(1).state, ROLLOUT_STATES.PUBLISHED);

  // Toggling published off restores copied (since it had been copied before)
  map.set(1, toggleSourcePublished(map.get(1)));
  assert.equal(map.get(1).state, ROLLOUT_STATES.COPIED);
});

test('toggling Needs review moves between needs-review and reviewed manually', () => {
  const map = createInitialRolloutState(SAMPLE_REPORT.results);

  map.set(3, toggleSourceReviewed(map.get(3)));
  assert.equal(map.get(3).state, ROLLOUT_STATES.REVIEWED);
  assert.equal(isRolloutDone(map.get(3)), true);
  assert.equal(summarizeRollout(SAMPLE_REPORT.results, map).done, 2);

  map.set(3, toggleSourceReviewed(map.get(3)));
  assert.equal(map.get(3).state, ROLLOUT_STATES.NEEDS_REVIEW);
  assert.equal(isRolloutDone(map.get(3)), false);
});

test('formats live handoff one-liner and full Markdown handoff report accurately', () => {
  const map = createInitialRolloutState(SAMPLE_REPORT.results);
  map.set(1, markSourceCopied(map.get(1)));
  map.set(1, toggleSourcePublished(map.get(1)));
  map.set(3, toggleSourceReviewed(map.get(3)));

  assert.equal(
    formatHandoffOneLiner(SAMPLE_REPORT, map),
    'Studio A → Studio B: Flyer caption updated, Reminder email already aligned, Registration page reviewed'
  );

  assert.equal(
    formatHandoffReport(SAMPLE_REPORT, map),
    [
      'Studio A → Studio B: Flyer caption updated, Reminder email already aligned, Registration page reviewed (3 of 3 channels done)',
      '',
      '- [x] Flyer caption — updated',
      '- [x] Reminder email — already aligned',
      '- [x] Registration page — reviewed',
    ].join('\n')
  );

  const cancelReport = {
    ...SAMPLE_REPORT,
    mode: 'cancel',
    proposedVenue: 'Cancelled',
  };
  assert.equal(
    formatHandoffOneLiner(cancelReport, map),
    'Venue cancelled (Studio A → Cancelled): Flyer caption updated, Reminder email already aligned, Registration page reviewed'
  );
});
