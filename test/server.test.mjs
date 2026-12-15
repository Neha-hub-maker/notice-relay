import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from '../src/server.mjs';

async function startTestServer() {
  const server = createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  return {
    baseUrl: `http://127.0.0.1:${port}`,
    close: () => new Promise((resolve, reject) => server.close((err) => (err ? reject(err) : resolve()))),
  };
}

test('serves HTML, CSS, JS, and health endpoints', async () => {
  const { baseUrl, close } = await startTestServer();
  try {
    const htmlRes = await fetch(`${baseUrl}/`);
    assert.equal(htmlRes.status, 200);
    assert.match(htmlRes.headers.get('content-type') || '', /text\/html/i);
    const html = await htmlRes.text();
    assert.match(html, /Notice Relay/);
    assert.match(html, /Try a sample/);
    assert.match(html, /Rehearse change/);

    const cssRes = await fetch(`${baseUrl}/styles.css`);
    assert.equal(cssRes.status, 200);
    assert.match(cssRes.headers.get('content-type') || '', /text\/css/i);

    const jsRes = await fetch(`${baseUrl}/app.js`);
    assert.equal(jsRes.status, 200);
    assert.match(jsRes.headers.get('content-type') || '', /text\/javascript/i);

    const healthRes = await fetch(`${baseUrl}/api/health`);
    assert.equal(healthRes.status, 200);
    assert.deepEqual(await healthRes.json(), { ok: true });
  } finally {
    await close();
  }
});

test('POST /api/check evaluates all three outcomes for the sample sources and preserves unrelated text', async () => {
  const { baseUrl, close } = await startTestServer();
  try {
    const flyerText = [
      'Spring Community Workshop — Saturday at 6:00 PM',
      'Venue: Studio A',
      "Bring a notebook. Last year's workshop in Studio A filled up early, so doors open at 5:30 PM.",
    ].join('\n');
    const emailText = [
      'Hi everyone,',
      "Quick reminder for tomorrow's workshop.",
      'Venue: Studio B',
      'Light snacks will be waiting in the lobby.',
    ].join('\n');
    const registrationText = [
      'Spring Community Workshop Registration',
      'Same room as last week.',
      'Reserve your seat by Friday at noon.',
    ].join('\n');

    const response = await fetch(`${baseUrl}/api/check`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        currentVenue: 'Studio A',
        proposedVenue: 'Studio B',
        sources: [
          { name: 'Flyer caption', text: flyerText },
          { name: 'Reminder email', text: emailText },
          { name: 'Registration page', text: registrationText },
        ],
      }),
    });

    assert.equal(response.status, 200);
    const data = await response.json();

    assert.equal(data.currentVenue, 'Studio A');
    assert.equal(data.proposedVenue, 'Studio B');
    assert.deepEqual(data.summary, {
      total: 3,
      needsUpdate: 1,
      alreadyAligned: 1,
      needsReview: 1,
    });

    assert.equal(data.results.length, 3);

    const [flyer, email, registration] = data.results;
    assert.equal(flyer.name, 'Flyer caption');
    assert.equal(flyer.status, 'needs-update');
    assert.equal(flyer.originalLine, 'Venue: Studio A');
    assert.equal(flyer.updatedLine, 'Venue: Studio B');
    assert.equal(
      flyer.correctedAnnouncement,
      [
        'Spring Community Workshop — Saturday at 6:00 PM',
        'Venue: Studio B',
        "Bring a notebook. Last year's workshop in Studio A filled up early, so doors open at 5:30 PM.",
      ].join('\n')
    );

    assert.equal(email.name, 'Reminder email');
    assert.equal(email.status, 'already-aligned');
    assert.equal(email.correctedAnnouncement, emailText);

    assert.equal(registration.name, 'Registration page');
    assert.equal(registration.status, 'needs-review');
    assert.match(registration.reason, /no recognized venue:/i);
    assert.equal(registration.correctedAnnouncement, registrationText);
  } finally {
    await close();
  }
});

test('POST /api/check accepts a single named announcement', async () => {
  const { baseUrl, close } = await startTestServer();
  try {
    const response = await fetch(`${baseUrl}/api/check`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        currentVenue: 'Room 101',
        proposedVenue: 'Room 204',
        sources: [{ name: 'Lobby sign', text: 'Venue: Room 101' }],
      }),
    });

    assert.equal(response.status, 200);
    const data = await response.json();
    assert.deepEqual(data.summary, {
      total: 1,
      needsUpdate: 1,
      alreadyAligned: 0,
      needsReview: 0,
    });
    assert.equal(data.results[0].correctedAnnouncement, 'Venue: Room 204');
  } finally {
    await close();
  }
});

test('POST /api/check rejects invalid venues, source counts, unnamed sources, and malformed JSON', async () => {
  const { baseUrl, close } = await startTestServer();
  try {
    const equivalentRes = await fetch(`${baseUrl}/api/check`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        currentVenue: 'Studio A',
        proposedVenue: '  studio a  ',
        sources: [{ name: 'Flyer', text: 'Venue: Studio A' }],
      }),
    });
    assert.equal(equivalentRes.status, 400);
    assert.match((await equivalentRes.json()).error, /differ/i);

    const tooManyRes = await fetch(`${baseUrl}/api/check`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        currentVenue: 'Studio A',
        proposedVenue: 'Studio B',
        sources: [
          { name: 'One', text: 'Venue: Studio A' },
          { name: 'Two', text: 'Venue: Studio B' },
          { name: 'Three', text: 'Same room' },
          { name: 'Four', text: 'Venue: Studio A' },
        ],
      }),
    });
    assert.equal(tooManyRes.status, 400);
    assert.match((await tooManyRes.json()).error, /between 1 and 3/i);

    const emptyNameRes = await fetch(`${baseUrl}/api/check`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        currentVenue: 'Studio A',
        proposedVenue: 'Studio B',
        sources: [{ name: '   ', text: 'Venue: Studio A' }],
      }),
    });
    assert.equal(emptyNameRes.status, 400);
    assert.match((await emptyNameRes.json()).error, /source name/i);

    const badJsonRes = await fetch(`${baseUrl}/api/check`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{not-valid-json',
    });
    assert.equal(badJsonRes.status, 400);
    assert.match((await badJsonRes.json()).error, /valid json/i);

    const wrongMethodRes = await fetch(`${baseUrl}/api/check`, { method: 'GET' });
    assert.equal(wrongMethodRes.status, 405);
    assert.equal(wrongMethodRes.headers.get('allow'), 'POST');
  } finally {
    await close();
  }
});
