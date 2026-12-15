export const ROLLOUT_STATES = Object.freeze({
  ALREADY_ALIGNED: 'already-aligned',
  READY_TO_COPY: 'ready-to-copy',
  COPIED: 'copied',
  PUBLISHED: 'published',
  NEEDS_REVIEW: 'needs-review',
  REVIEWED: 'reviewed',
});

const DONE_STATES = new Set([
  ROLLOUT_STATES.ALREADY_ALIGNED,
  ROLLOUT_STATES.PUBLISHED,
  ROLLOUT_STATES.REVIEWED,
]);

export function initialRolloutEntry(outcomeStatus) {
  if (outcomeStatus === 'already-aligned') {
    return { state: ROLLOUT_STATES.ALREADY_ALIGNED, hasCopied: false };
  }
  if (outcomeStatus === 'needs-update') {
    return { state: ROLLOUT_STATES.READY_TO_COPY, hasCopied: false };
  }
  return { state: ROLLOUT_STATES.NEEDS_REVIEW, hasCopied: false };
}

export function createInitialRolloutState(results) {
  const map = new Map();
  results.forEach((result) => {
    map.set(result.id, initialRolloutEntry(result.status));
  });
  return map;
}

export function isRolloutDone(entry) {
  return Boolean(entry && DONE_STATES.has(entry.state));
}

export function markSourceCopied(entry) {
  if (!entry) {
    return { state: ROLLOUT_STATES.COPIED, hasCopied: true };
  }
  if (entry.state === ROLLOUT_STATES.PUBLISHED) {
    return { ...entry, hasCopied: true };
  }
  if (entry.state === ROLLOUT_STATES.READY_TO_COPY || entry.state === ROLLOUT_STATES.COPIED) {
    return { state: ROLLOUT_STATES.COPIED, hasCopied: true };
  }
  return { ...entry };
}

export function toggleSourcePublished(entry) {
  if (!entry) {
    return { state: ROLLOUT_STATES.PUBLISHED, hasCopied: false };
  }
  if (entry.state === ROLLOUT_STATES.PUBLISHED) {
    return {
      state: entry.hasCopied ? ROLLOUT_STATES.COPIED : ROLLOUT_STATES.READY_TO_COPY,
      hasCopied: entry.hasCopied,
    };
  }
  if (entry.state === ROLLOUT_STATES.READY_TO_COPY || entry.state === ROLLOUT_STATES.COPIED) {
    return { state: ROLLOUT_STATES.PUBLISHED, hasCopied: entry.hasCopied };
  }
  return { ...entry };
}

export function toggleSourceReviewed(entry) {
  if (!entry) {
    return { state: ROLLOUT_STATES.REVIEWED, hasCopied: false };
  }
  if (entry.state === ROLLOUT_STATES.REVIEWED) {
    return { state: ROLLOUT_STATES.NEEDS_REVIEW, hasCopied: false };
  }
  if (entry.state === ROLLOUT_STATES.NEEDS_REVIEW) {
    return { state: ROLLOUT_STATES.REVIEWED, hasCopied: false };
  }
  return { ...entry };
}

export function summarizeRollout(results, rolloutMap) {
  const total = results.length;
  let done = 0;
  let copiedPending = 0;

  results.forEach((result) => {
    const entry = rolloutMap.get(result.id) || initialRolloutEntry(result.status);
    if (isRolloutDone(entry)) {
      done += 1;
    } else if (entry.state === ROLLOUT_STATES.COPIED) {
      copiedPending += 1;
    }
  });

  const remaining = total - done;
  const percent = total === 0 ? 0 : Math.round((done / total) * 100);

  return {
    total,
    done,
    remaining,
    copiedPending,
    percent,
    allDone: total > 0 && done === total,
  };
}

export function describeRolloutStateForHandoff(entry) {
  const state = entry?.state;
  switch (state) {
    case ROLLOUT_STATES.ALREADY_ALIGNED:
      return 'already aligned';
    case ROLLOUT_STATES.PUBLISHED:
      return 'updated';
    case ROLLOUT_STATES.COPIED:
      return 'copied (pending publish)';
    case ROLLOUT_STATES.READY_TO_COPY:
      return 'pending update';
    case ROLLOUT_STATES.REVIEWED:
      return 'reviewed';
    case ROLLOUT_STATES.NEEDS_REVIEW:
    default:
      return 'needs review';
  }
}

export function formatHandoffOneLiner(report, rolloutMap) {
  const parts = report.results.map((result) => {
    const entry = rolloutMap.get(result.id) || initialRolloutEntry(result.status);
    return `${result.name} ${describeRolloutStateForHandoff(entry)}`;
  });

  const prefix =
    report.mode === 'cancel'
      ? `Venue cancelled (${report.currentVenue} → ${report.proposedVenue})`
      : `${report.currentVenue} → ${report.proposedVenue}`;

  return `${prefix}: ${parts.join(', ')}`;
}

export function formatHandoffReport(report, rolloutMap) {
  const progress = summarizeRollout(report.results, rolloutMap);
  const channelWord = progress.total === 1 ? 'channel' : 'channels';
  const oneLiner = formatHandoffOneLiner(report, rolloutMap);

  const checklistLines = report.results.map((result) => {
    const entry = rolloutMap.get(result.id) || initialRolloutEntry(result.status);
    const mark = isRolloutDone(entry) ? 'x' : ' ';
    return `- [${mark}] ${result.name} — ${describeRolloutStateForHandoff(entry)}`;
  });

  return [
    `${oneLiner} (${progress.done} of ${progress.total} ${channelWord} done)`,
    '',
    ...checklistLines,
  ].join('\n');
}
