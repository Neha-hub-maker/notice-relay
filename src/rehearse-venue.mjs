const VENUE_LINE_PATTERN = /^(\s*)(venue:)(\s*)(.*?)(\s*)$/i;

function normalizeVenue(value) {
  return value.trim().toLowerCase();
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

export function rehearseVenueChange(currentVenue, proposedVenue, announcement) {
  validateInputs(currentVenue, proposedVenue, announcement);

  const trimmedCurrent = currentVenue.trim();
  const trimmedProposed = proposedVenue.trim();
  const normalizedCurrent = normalizeVenue(trimmedCurrent);
  const normalizedProposed = normalizeVenue(trimmedProposed);

  const segments = announcement.split(/(\r\n|\n)/);
  const matches = [];

  for (let i = 0; i < segments.length; i += 2) {
    const rawLine = segments[i];
    const match = VENUE_LINE_PATTERN.exec(rawLine);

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

  if (matches.length === 0) {
    return {
      status: 'needs-review',
      reason: 'No recognized Venue: line found.',
      originalLine: null,
      updatedLine: null,
      matchedLines: [],
      lineNumbers: [],
      detectedVenue: null,
      correctedAnnouncement: announcement,
    };
  }

  if (matches.length > 1) {
    return {
      status: 'needs-review',
      reason: `Multiple Venue: lines found (${matches.length}).`,
      originalLine: null,
      updatedLine: null,
      matchedLines: matches.map((entry) => entry.rawLine),
      lineNumbers: matches.map((entry) => entry.lineNumber),
      detectedVenue: null,
      correctedAnnouncement: announcement,
    };
  }

  const [entry] = matches;

  if (entry.value === '') {
    return {
      status: 'needs-review',
      reason: 'Venue: line has a blank value.',
      originalLine: entry.rawLine,
      updatedLine: null,
      matchedLines: [entry.rawLine],
      lineNumbers: [entry.lineNumber],
      detectedVenue: '',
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
      reason: 'Venue: line matches the current venue.',
      originalLine: entry.rawLine,
      updatedLine,
      matchedLines: [entry.rawLine],
      lineNumbers: [entry.lineNumber],
      detectedVenue: entry.value,
      correctedAnnouncement: updatedSegments.join(''),
    };
  }

  if (normalizedValue === normalizedProposed) {
    return {
      status: 'already-aligned',
      reason: 'Venue: line already matches the proposed venue.',
      originalLine: entry.rawLine,
      updatedLine: null,
      matchedLines: [entry.rawLine],
      lineNumbers: [entry.lineNumber],
      detectedVenue: entry.value,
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
    correctedAnnouncement: announcement,
  };
}
