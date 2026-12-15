import { rehearseVenueChange } from './rehearse-venue.mjs';

export const MIN_SOURCES = 1;
export const MAX_SOURCES = 3;

export function rehearseVenueBatch(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error('Request body must be a JSON object.');
  }

  const { currentVenue, proposedVenue, sources } = payload;

  // Validate venue inputs first using the single-announcement checker as source of truth.
  rehearseVenueChange(currentVenue, proposedVenue, '');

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

    return {
      id: index + 1,
      name: source.name.trim(),
      text: source.text,
    };
  });

  const results = normalizedSources.map((source) => {
    const outcome = rehearseVenueChange(currentVenue, proposedVenue, source.text);
    return {
      id: source.id,
      name: source.name,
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
    currentVenue: currentVenue.trim(),
    proposedVenue: proposedVenue.trim(),
    summary,
    results,
  };
}
