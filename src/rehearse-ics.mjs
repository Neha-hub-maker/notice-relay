import { buildVenueMentionPattern } from './rehearse-venue.mjs';

const VCALENDAR_MARKER = /^\s*BEGIN:VCALENDAR\s*$/im;
const LOCATION_LINE_PATTERN = /^([ \t]*)(LOCATION(?:;[^:]*)?:)([ \t]*)(.*?)([ \t]*)$/i;
const STATUS_LINE_PATTERN = /^([ \t]*)(STATUS(?:;[^:]*)?:)([ \t]*)(.*?)([ \t]*)$/i;
const FOLDED_CONTINUATION_PATTERN = /^[ \t](.*)$/;

function normalizeVenue(value) {
  return value.trim().toLowerCase();
}

export function isIcsCalendarText(text) {
  return typeof text === 'string' && VCALENDAR_MARKER.test(text);
}

export function unescapeIcsText(value) {
  return value
    .replace(/\\n/gi, '\n')
    .replace(/\\,/g, ',')
    .replace(/\\;/g, ';')
    .replace(/\\\\/g, '\\');
}

export function escapeIcsText(value) {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

function validateInputs(currentVenue, proposedVenue, icsText) {
  if (typeof currentVenue !== 'string' || currentVenue.trim() === '') {
    throw new Error('Current venue must be a non-empty string.');
  }

  if (typeof proposedVenue !== 'string' || proposedVenue.trim() === '') {
    throw new Error('Proposed venue must be a non-empty string.');
  }

  if (normalizeVenue(currentVenue) === normalizeVenue(proposedVenue)) {
    throw new Error('Proposed venue must differ from the current venue.');
  }

  if (typeof icsText !== 'string') {
    throw new Error('Announcement must be a string.');
  }
}

function collectPropertyMatches(segments, pattern) {
  const matches = [];

  for (let i = 0; i < segments.length; i += 2) {
    const rawLine = segments[i];
    const match = pattern.exec(rawLine);

    if (match) {
      let endSegmentIndex = i;
      let unfoldedValue = match[4];
      const rawLines = [rawLine];

      // Unfold any RFC 5545 continuation lines (starting with a single space or tab).
      while (endSegmentIndex + 2 < segments.length) {
        const nextLine = segments[endSegmentIndex + 2];
        const foldMatch = FOLDED_CONTINUATION_PATTERN.exec(nextLine);
        if (!foldMatch) {
          break;
        }
        unfoldedValue += foldMatch[1];
        rawLines.push(nextLine);
        endSegmentIndex += 2;
      }

      const displayValue = unescapeIcsText(unfoldedValue.trim());

      matches.push({
        startSegmentIndex: i,
        endSegmentIndex,
        lineNumber: i / 2 + 1,
        lineSpan: (endSegmentIndex - i) / 2 + 1,
        rawLine: rawLines.join('\n'),
        leadingWhitespace: match[1],
        label: match[2],
        labelSeparator: match[3],
        trailingWhitespace: endSegmentIndex === i ? match[5] : '',
        value: displayValue,
      });

      i = endSegmentIndex;
    }
  }

  return matches;
}

function findUntouchedIcsMentions(segments, currentVenue, locationMatches) {
  const trimmedCurrent = currentVenue.trim();
  const mentionPattern = buildVenueMentionPattern(trimmedCurrent);
  const excludedIndices = new Set();

  locationMatches.forEach((entry) => {
    for (let idx = entry.startSegmentIndex; idx <= entry.endSegmentIndex; idx += 2) {
      excludedIndices.add(idx);
    }
  });

  const mentions = [];

  for (let i = 0; i < segments.length; i += 2) {
    if (excludedIndices.has(i)) {
      continue;
    }

    const rawLine = segments[i];
    let endSegmentIndex = i;
    let unfoldedLine = rawLine;
    const rawLines = [rawLine];

    while (endSegmentIndex + 2 < segments.length && !excludedIndices.has(endSegmentIndex + 2)) {
      const nextLine = segments[endSegmentIndex + 2];
      const foldMatch = FOLDED_CONTINUATION_PATTERN.exec(nextLine);
      if (!foldMatch) {
        break;
      }
      unfoldedLine += foldMatch[1];
      rawLines.push(nextLine);
      endSegmentIndex += 2;
    }

    const candidateText = unescapeIcsText(unfoldedLine);
    if (candidateText !== '' && mentionPattern.test(candidateText)) {
      const lineNumber = i / 2 + 1;
      mentions.push({
        lineNumber,
        line: rawLines.join('\n'),
        venue: trimmedCurrent,
        note: `Line ${lineNumber} mentions ${trimmedCurrent} in prose — intentionally left unchanged.`,
      });
    }

    i = endSegmentIndex;
  }

  return mentions;
}

function detectLineEnding(segments) {
  for (let i = 1; i < segments.length; i += 2) {
    if (segments[i] === '\r\n' || segments[i] === '\n') {
      return segments[i];
    }
  }
  return '\r\n';
}

function spanToLineNumbers(entry) {
  return Array.from({ length: entry.lineSpan }, (_, idx) => entry.lineNumber + idx);
}

export function rehearseIcsVenueChange(
  currentVenue,
  proposedVenue,
  icsText,
  options = {}
) {
  validateInputs(currentVenue, proposedVenue, icsText);

  const markCancelled = Boolean(options.markCancelled);
  const trimmedCurrent = currentVenue.trim();
  const trimmedProposed = proposedVenue.trim();
  const normalizedCurrent = normalizeVenue(trimmedCurrent);
  const normalizedProposed = normalizeVenue(trimmedProposed);

  const segments = icsText.split(/(\r\n|\n)/);
  const locationMatches = collectPropertyMatches(segments, LOCATION_LINE_PATTERN);
  const untouchedMentions = findUntouchedIcsMentions(segments, trimmedCurrent, locationMatches);

  if (locationMatches.length === 0) {
    return {
      format: 'ics',
      status: 'needs-review',
      reason: 'No recognized LOCATION: line found in calendar invite.',
      originalLine: null,
      updatedLine: null,
      matchedLines: [],
      lineNumbers: [],
      beforeHighlightLines: [],
      afterHighlightLines: [],
      detectedVenue: null,
      untouchedMentions,
      correctedAnnouncement: icsText,
    };
  }

  if (locationMatches.length > 1) {
    return {
      format: 'ics',
      status: 'needs-review',
      reason: `Multiple LOCATION: lines found (${locationMatches.length}).`,
      originalLine: null,
      updatedLine: null,
      matchedLines: locationMatches.map((entry) => entry.rawLine),
      lineNumbers: locationMatches.map((entry) => entry.lineNumber),
      beforeHighlightLines: [],
      afterHighlightLines: [],
      detectedVenue: null,
      untouchedMentions,
      correctedAnnouncement: icsText,
    };
  }

  const [locationEntry] = locationMatches;

  if (locationEntry.value === '') {
    return {
      format: 'ics',
      status: 'needs-review',
      reason: 'LOCATION: line has a blank value.',
      originalLine: locationEntry.rawLine,
      updatedLine: null,
      matchedLines: [locationEntry.rawLine],
      lineNumbers: [locationEntry.lineNumber],
      beforeHighlightLines: [],
      afterHighlightLines: [],
      detectedVenue: '',
      untouchedMentions,
      correctedAnnouncement: icsText,
    };
  }

  const normalizedValue = normalizeVenue(locationEntry.value);
  const matchesCurrent = normalizedValue === normalizedCurrent;
  const matchesProposed = normalizedValue === normalizedProposed;

  if (!matchesCurrent && !matchesProposed) {
    return {
      format: 'ics',
      status: 'needs-review',
      reason: `Unrecognized calendar location "${locationEntry.value}" matches neither "${trimmedCurrent}" nor "${trimmedProposed}".`,
      originalLine: locationEntry.rawLine,
      updatedLine: null,
      matchedLines: [locationEntry.rawLine],
      lineNumbers: [locationEntry.lineNumber],
      beforeHighlightLines: [],
      afterHighlightLines: [],
      detectedVenue: locationEntry.value,
      untouchedMentions,
      correctedAnnouncement: icsText,
    };
  }

  // When marking an .ics invite cancelled, also inspect RFC 5545 STATUS: lines.
  let statusEntry = null;
  let needsStatusUpdate = false;
  let shouldInsertStatus = false;

  if (markCancelled) {
    const statusMatches = collectPropertyMatches(segments, STATUS_LINE_PATTERN);
    if (statusMatches.length > 1) {
      return {
        format: 'ics',
        status: 'needs-review',
        reason: `Multiple STATUS: lines found (${statusMatches.length}).`,
        originalLine: null,
        updatedLine: null,
        matchedLines: statusMatches.map((entry) => entry.rawLine),
        lineNumbers: statusMatches.map((entry) => entry.lineNumber),
        beforeHighlightLines: [],
        afterHighlightLines: [],
        detectedVenue: locationEntry.value,
        untouchedMentions,
        correctedAnnouncement: icsText,
      };
    }

    if (statusMatches.length === 1) {
      statusEntry = statusMatches[0];
      if (normalizeVenue(statusEntry.value) !== 'cancelled') {
        needsStatusUpdate = true;
      }
    } else {
      shouldInsertStatus = true;
    }
  }

  if (matchesProposed && !needsStatusUpdate && !shouldInsertStatus) {
    const matchedLines = statusEntry
      ? [locationEntry.rawLine, statusEntry.rawLine]
      : [locationEntry.rawLine];
    const lineNumbers = statusEntry
      ? [locationEntry.lineNumber, statusEntry.lineNumber]
      : [locationEntry.lineNumber];

    return {
      format: 'ics',
      status: 'already-aligned',
      reason: markCancelled
        ? 'Calendar LOCATION: already matches and STATUS:CANCELLED is set.'
        : 'Calendar LOCATION: line already matches the proposed venue.',
      originalLine: locationEntry.rawLine,
      updatedLine: null,
      matchedLines,
      lineNumbers,
      beforeHighlightLines: [],
      afterHighlightLines: [],
      detectedVenue: locationEntry.value,
      untouchedMentions,
      correctedAnnouncement: icsText,
    };
  }

  // Build updated segments in reverse segment order so earlier indices stay valid.
  const lineEnding = detectLineEnding(segments);
  const updatedSegments = [...segments];
  const escapedProposed = escapeIcsText(trimmedProposed);
  const updatedLocationLine = `${locationEntry.leadingWhitespace}${locationEntry.label}${locationEntry.labelSeparator}${escapedProposed}${locationEntry.trailingWhitespace}`;
  const updatedStatusLine = statusEntry
    ? `${statusEntry.leadingWhitespace}${statusEntry.label}${statusEntry.labelSeparator}CANCELLED${statusEntry.trailingWhitespace}`
    : `${locationEntry.leadingWhitespace}STATUS:CANCELLED`;

  const edits = [];
  if (matchesCurrent) {
    edits.push({
      kind: 'replace',
      startSegmentIndex: locationEntry.startSegmentIndex,
      endSegmentIndex: locationEntry.endSegmentIndex,
      replacement: [updatedLocationLine],
    });
  }

  if (needsStatusUpdate && statusEntry) {
    edits.push({
      kind: 'replace',
      startSegmentIndex: statusEntry.startSegmentIndex,
      endSegmentIndex: statusEntry.endSegmentIndex,
      replacement: [updatedStatusLine],
    });
  } else if (shouldInsertStatus) {
    edits.push({
      kind: 'insert-after',
      afterSegmentIndex: locationEntry.endSegmentIndex,
      insertion: [lineEnding, updatedStatusLine],
    });
  }

  // Sort edits descending by index so splicing does not shift earlier indices.
  // If replacing and inserting at the same locationEntry, insert-after runs first (higher index).
  edits.sort((a, b) => {
    const posA = a.kind === 'insert-after' ? a.afterSegmentIndex + 0.5 : a.startSegmentIndex;
    const posB = b.kind === 'insert-after' ? b.afterSegmentIndex + 0.5 : b.startSegmentIndex;
    return posB - posA;
  });

  edits.forEach((edit) => {
    if (edit.kind === 'insert-after') {
      updatedSegments.splice(edit.afterSegmentIndex + 1, 0, ...edit.insertion);
    } else {
      const deleteCount = edit.endSegmentIndex - edit.startSegmentIndex + 1;
      updatedSegments.splice(edit.startSegmentIndex, deleteCount, ...edit.replacement);
    }
  });

  const correctedAnnouncement = updatedSegments.join('');

  // Compute exact before/after highlight line numbers for the diff view.
  const beforeHighlightLines = [];
  if (matchesCurrent) {
    beforeHighlightLines.push(...spanToLineNumbers(locationEntry));
  }
  if (needsStatusUpdate && statusEntry) {
    beforeHighlightLines.push(...spanToLineNumbers(statusEntry));
  }
  beforeHighlightLines.sort((a, b) => a - b);

  // Compute exact line numbers in the resulting text.
  const afterSegments = correctedAnnouncement.split(/(\r\n|\n)/);
  const afterHighlightLines = [];
  const afterLocations = collectPropertyMatches(afterSegments, LOCATION_LINE_PATTERN);
  if (matchesCurrent && afterLocations[0]) {
    afterHighlightLines.push(afterLocations[0].lineNumber);
  }
  if (needsStatusUpdate || shouldInsertStatus) {
    const afterStatuses = collectPropertyMatches(afterSegments, STATUS_LINE_PATTERN);
    if (afterStatuses[0]) {
      afterHighlightLines.push(afterStatuses[0].lineNumber);
    }
  }
  afterHighlightLines.sort((a, b) => a - b);

  const matchedLines = [];
  const lineNumbers = [];
  if (matchesCurrent || !statusEntry) {
    matchedLines.push(locationEntry.rawLine);
    lineNumbers.push(locationEntry.lineNumber);
  }
  if (statusEntry && needsStatusUpdate) {
    matchedLines.push(statusEntry.rawLine);
    lineNumbers.push(statusEntry.lineNumber);
  }

  let reason = 'Calendar LOCATION: line matches the current venue.';
  if (matchesCurrent && (needsStatusUpdate || shouldInsertStatus)) {
    reason = 'Calendar LOCATION: matches cancelled venue and needs STATUS:CANCELLED.';
  } else if (matchesProposed && needsStatusUpdate) {
    reason = 'Calendar LOCATION: matches, but STATUS: is not CANCELLED.';
  } else if (matchesProposed && shouldInsertStatus) {
    reason = 'Calendar LOCATION: matches, but STATUS:CANCELLED is missing.';
  }

  return {
    format: 'ics',
    status: 'needs-update',
    reason,
    originalLine: matchesCurrent ? locationEntry.rawLine : statusEntry?.rawLine ?? locationEntry.rawLine,
    updatedLine: matchesCurrent ? updatedLocationLine : updatedStatusLine,
    matchedLines,
    lineNumbers,
    beforeHighlightLines,
    afterHighlightLines,
    detectedVenue: locationEntry.value,
    untouchedMentions,
    correctedAnnouncement,
  };
}
