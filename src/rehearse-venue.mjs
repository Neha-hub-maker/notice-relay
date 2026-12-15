export const RECOGNIZED_VENUE_LABELS = Object.freeze(['Venue', 'Location', 'Where']);

function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function normalizeVenue(value) {
  return value.trim().toLowerCase();
}

function buildLabelPattern(labels) {
  const sanitized = labels
    .map((label) => (typeof label === 'string' ? label.trim().replace(/:$/, '') : ''))
    .filter(Boolean);

  if (sanitized.length === 0) {
    throw new Error('At least one recognized venue label is required.');
  }

  const alternation = sanitized.map(escapeRegExp).join('|');
  return new RegExp(`^(\\s*)((?:${alternation}):)(\\s*)(.*?)(\\s*)$`, 'i');
}

function formatLabelList(labels) {
  const formatted = labels.map((label) => `${label.trim().replace(/:$/, '')}:`);
  if (formatted.length === 1) {
    return formatted[0];
  }
  if (formatted.length === 2) {
    return `${formatted[0]} or ${formatted[1]}`;
  }
  return `${formatted.slice(0, -1).join(', ')}, or ${formatted[formatted.length - 1]}`;
}

export function buildVenueMentionPattern(venue) {
  const trimmed = venue.trim();
  const escaped = escapeRegExp(trimmed);
  const startBoundary = /^[a-z0-9]/i.test(trimmed) ? '(?<![a-z0-9])' : '';
  const endBoundary = /[a-z0-9]$/i.test(trimmed) ? '(?![a-z0-9])' : '';
  return new RegExp(`${startBoundary}${escaped}${endBoundary}`, 'i');
}

export function findUntouchedVenueMentions(segments, currentVenue, excludedSegmentIndices = new Set()) {
  const trimmedCurrent = currentVenue.trim();
  const mentionPattern = buildVenueMentionPattern(trimmedCurrent);
  const mentions = [];

  for (let i = 0; i < segments.length; i += 2) {
    if (excludedSegmentIndices.has(i)) {
      continue;
    }
    const rawLine = segments[i];
    if (rawLine !== '' && mentionPattern.test(rawLine)) {
      const lineNumber = i / 2 + 1;
      mentions.push({
        lineNumber,
        line: rawLine,
        venue: trimmedCurrent,
        note: `Line ${lineNumber} mentions ${trimmedCurrent} in prose — intentionally left unchanged.`,
      });
    }
  }

  return mentions;
}

function validateInputs(currentVenue, proposedVenue, announcement) {
  if (typeof currentVenue !== 'string' || currentVenue.trim() === '') {
    throw new Error('Current venue must be a non-empty string.');
  }

  if (typeof proposedVenue !== 'string' || proposedVenue.trim() === '') {
    throw new Error('Proposed venue must be a non-empty string.');
  }

  if (normalizeVenue(currentVenue) === normalizeVenue(proposedVenue)) {
    throw new Error('Proposed venue must differ from the current venue.');
  }

  if (typeof announcement !== 'string') {
    throw new Error('Announcement must be a string.');
  }
}

export function rehearseVenueChange(
  currentVenue,
  proposedVenue,
  announcement,
  options = {}
) {
  validateInputs(currentVenue, proposedVenue, announcement);

  const labels = Array.isArray(options.labels) && options.labels.length > 0
    ? options.labels
    : RECOGNIZED_VENUE_LABELS;
  const venueLinePattern = buildLabelPattern(labels);
  const labelListText = formatLabelList(labels);
  const labelSlashText = labels.map((l) => `${l.trim().replace(/:$/, '')}:`).join('/');

  const trimmedCurrent = currentVenue.trim();
  const trimmedProposed = proposedVenue.trim();
  const normalizedCurrent = normalizeVenue(trimmedCurrent);
  const normalizedProposed = normalizeVenue(trimmedProposed);

  const segments = announcement.split(/(\r\n|\n)/);
  const matches = [];

  for (let i = 0; i < segments.length; i += 2) {
    const rawLine = segments[i];
    const match = venueLinePattern.exec(rawLine);

    if (match) {
      matches.push({
        segmentIndex: i,
        lineNumber: i / 2 + 1,
        rawLine,
        leadingWhitespace: match[1],
        label: match[2],
        labelSeparator: match[3],
        value: match[4],
        trailingWhitespace: match[5],
      });
    }
  }

  const matchedSegmentIndices = new Set(matches.map((entry) => entry.segmentIndex));
  const untouchedMentions = findUntouchedVenueMentions(
    segments,
    trimmedCurrent,
    matchedSegmentIndices
  );

  if (matches.length === 0) {
    return {
      status: 'needs-review',
      reason: `No recognized ${labelListText} line found.`,
      originalLine: null,
      updatedLine: null,
      matchedLines: [],
      lineNumbers: [],
      detectedVenue: null,
      untouchedMentions,
      correctedAnnouncement: announcement,
    };
  }

  if (matches.length > 1) {
    return {
      status: 'needs-review',
      reason: `Multiple ${labelSlashText} lines found (${matches.length}).`,
      originalLine: null,
      updatedLine: null,
      matchedLines: matches.map((entry) => entry.rawLine),
      lineNumbers: matches.map((entry) => entry.lineNumber),
      detectedVenue: null,
      untouchedMentions,
      correctedAnnouncement: announcement,
    };
  }

  const [entry] = matches;

  if (entry.value === '') {
    return {
      status: 'needs-review',
      reason: `${entry.label} line has a blank value.`,
      originalLine: entry.rawLine,
      updatedLine: null,
      matchedLines: [entry.rawLine],
      lineNumbers: [entry.lineNumber],
      detectedVenue: '',
      untouchedMentions,
      correctedAnnouncement: announcement,
    };
  }

  const normalizedValue = normalizeVenue(entry.value);

  if (normalizedValue === normalizedCurrent) {
    const updatedLine = `${entry.leadingWhitespace}${entry.label}${entry.labelSeparator}${trimmedProposed}${entry.trailingWhitespace}`;
    const updatedSegments = [...segments];
    updatedSegments[entry.segmentIndex] = updatedLine;

    return {
      status: 'needs-update',
      reason: `${entry.label} line matches the current venue.`,
      originalLine: entry.rawLine,
      updatedLine,
      matchedLines: [entry.rawLine],
      lineNumbers: [entry.lineNumber],
      detectedVenue: entry.value,
      untouchedMentions,
      correctedAnnouncement: updatedSegments.join(''),
    };
  }

  if (normalizedValue === normalizedProposed) {
    return {
      status: 'already-aligned',
      reason: `${entry.label} line already matches the proposed venue.`,
      originalLine: entry.rawLine,
      updatedLine: null,
      matchedLines: [entry.rawLine],
      lineNumbers: [entry.lineNumber],
      detectedVenue: entry.value,
      untouchedMentions,
      correctedAnnouncement: announcement,
    };
  }

  return {
    status: 'needs-review',
    reason: `Unrecognized venue "${entry.value}" matches neither "${trimmedCurrent}" nor "${trimmedProposed}".`,
    originalLine: entry.rawLine,
    updatedLine: null,
    matchedLines: [entry.rawLine],
    lineNumbers: [entry.lineNumber],
    detectedVenue: entry.value,
    untouchedMentions,
    correctedAnnouncement: announcement,
  };
}
