import { RECOGNIZED_VENUE_LABELS, rehearseVenueChange } from './rehearse-venue.mjs';
import { isIcsCalendarText, rehearseIcsVenueChange } from './rehearse-ics.mjs';

export const MIN_SOURCES = 1;
export const MAX_SOURCES = 6;
export const DEFAULT_CANCELLED_STATUS = 'Cancelled';

export const ALLOWED_MODES = Object.freeze(['move', 'cancel']);

export const ALLOWED_CHANNEL_TYPES = Object.freeze([
  'email',
  'calendar',
  'registration',
  'chat',
  'social',
]);

const ALLOWED_URL_PROTOCOLS = new Set(['http:', 'https:', 'mailto:']);

export function validateChannelUrl(rawUrl, label) {
  if (rawUrl === undefined || rawUrl === null || rawUrl === '') {
    return null;
  }
  if (typeof rawUrl !== 'string') {
    throw new Error(`${label} channel link must be a string.`);
  }

  const trimmed = rawUrl.trim();
  if (trimmed === '') {
    return null;
  }

  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(`${label} channel link must be a valid http(s) or mailto URL.`);
  }

  if (!ALLOWED_URL_PROTOCOLS.has(parsed.protocol)) {
    throw new Error(`${label} channel link must use http://, https://, or mailto:.`);
  }

  return trimmed;
}

function validateChannelType(rawType, label) {
  if (rawType === undefined || rawType === null || rawType === '') {
    return null;
  }
  if (typeof rawType !== 'string') {
    throw new Error(`${label} channel type must be a string.`);
  }
  const normalized = rawType.trim().toLowerCase();
  if (normalized === '') {
    return null;
  }
  if (!ALLOWED_CHANNEL_TYPES.includes(normalized)) {
    throw new Error(
      `${label} channel type must be one of: ${ALLOWED_CHANNEL_TYPES.join(', ')}.`
    );
  }
  return normalized;
}

function validateMode(rawMode) {
  if (rawMode === undefined || rawMode === null || rawMode === '') {
    return 'move';
  }
  if (typeof rawMode !== 'string' || !ALLOWED_MODES.includes(rawMode)) {
    throw new Error(`Mode must be one of: ${ALLOWED_MODES.join(', ')}.`);
  }
  return rawMode;
}

function sanitizeFileName(rawFileName) {
  if (typeof rawFileName !== 'string') {
    return null;
  }
  const base = rawFileName.trim().replace(/^.*[/\\]/, '');
  return base === '' ? null : base;
}

export function rehearseVenueBatch(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error('Request body must be a JSON object.');
  }

  const mode = validateMode(payload.mode);
  const markIcsCancelled = mode === 'cancel' ? Boolean(payload.markIcsCancelled) : false;
  const { currentVenue, sources } = payload;

  let effectiveProposedVenue = payload.proposedVenue;
  if (
    mode === 'cancel' &&
    (effectiveProposedVenue === undefined ||
      effectiveProposedVenue === null ||
      (typeof effectiveProposedVenue === 'string' && effectiveProposedVenue.trim() === ''))
  ) {
    effectiveProposedVenue = DEFAULT_CANCELLED_STATUS;
  }

  // Validate venue inputs first using the single-announcement checker as source of truth.
  rehearseVenueChange(currentVenue, effectiveProposedVenue, '');

  if (!Array.isArray(sources) || sources.length < MIN_SOURCES || sources.length > MAX_SOURCES) {
    throw new Error(`Provide between ${MIN_SOURCES} and ${MAX_SOURCES} named announcements.`);
  }

  const normalizedSources = sources.map((source, index) => {
    const label = `Announcement ${index + 1}`;
    if (!source || typeof source !== 'object' || Array.isArray(source)) {
      throw new Error(`${label} must be an object with name and text.`);
    }
    if (typeof source.name !== 'string' || source.name.trim() === '') {
      throw new Error(`${label} needs a source name.`);
    }
    if (typeof source.text !== 'string') {
      throw new Error(`${label} text must be a string.`);
    }

    const channelType = validateChannelType(source.channelType, label);
    const channelUrl = validateChannelUrl(source.channelUrl, label);
    const fileName = sanitizeFileName(source.fileName);
    const useIcs = source.format === 'ics' || isIcsCalendarText(source.text);

    return {
      id: index + 1,
      name: source.name.trim(),
      text: source.text,
      channelType: channelType || (useIcs ? 'calendar' : null),
      channelUrl,
      fileName,
      format: useIcs ? 'ics' : 'text',
    };
  });

  const results = normalizedSources.map((source) => {
    const outcome =
      source.format === 'ics'
        ? rehearseIcsVenueChange(currentVenue, effectiveProposedVenue, source.text, {
            markCancelled: markIcsCancelled,
          })
        : {
            format: 'text',
            ...rehearseVenueChange(currentVenue, effectiveProposedVenue, source.text),
          };

    return {
      id: source.id,
      name: source.name,
      channelType: source.channelType,
      channelUrl: source.channelUrl,
      fileName: source.fileName,
      originalAnnouncement: source.text,
      ...outcome,
    };
  });

  const summary = {
    total: results.length,
    needsUpdate: results.filter((item) => item.status === 'needs-update').length,
    alreadyAligned: results.filter((item) => item.status === 'already-aligned').length,
    needsReview: results.filter((item) => item.status === 'needs-review').length,
  };

  return {
    mode,
    markIcsCancelled,
    recognizedLabels: [...RECOGNIZED_VENUE_LABELS],
    currentVenue: currentVenue.trim(),
    proposedVenue: effectiveProposedVenue.trim(),
    summary,
    results,
  };
}
