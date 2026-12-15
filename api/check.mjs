import { rehearseVenueBatch } from '../src/rehearse-batch.mjs';

const MAX_BODY_BYTES = 100 * 1024;

function jsonResponse(payload, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      ...extraHeaders,
    },
  });
}

export default {
  async fetch(request) {
    if (request.method !== 'POST') {
      return jsonResponse(
        { error: 'Method not allowed. Use POST /api/check.' },
        405,
        { Allow: 'POST' }
      );
    }

    let raw;
    try {
      raw = await request.text();
    } catch {
      return jsonResponse({ error: 'Could not read request body.' }, 400);
    }

    if (new TextEncoder().encode(raw).byteLength > MAX_BODY_BYTES) {
      return jsonResponse({ error: 'Request payload is too large.' }, 413);
    }

    if (raw.trim() === '') {
      return jsonResponse({ error: 'Request body must be valid JSON.' }, 400);
    }

    let payload;
    try {
      payload = JSON.parse(raw);
    } catch {
      return jsonResponse({ error: 'Request body must be valid JSON.' }, 400);
    }

    try {
      const report = rehearseVenueBatch(payload);
      return jsonResponse(report, 200);
    } catch (error) {
      return jsonResponse({ error: error.message }, 400);
    }
  },
};
