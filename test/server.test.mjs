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

    const rolloutRes = await fetch(`${baseUrl}/rollout.js`);
    assert.equal(rolloutRes.status, 200);
    assert.match(rolloutRes.headers.get('content-type') || '', /text\/javascript/i);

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
    assert.deepEqual(data.recognizedLabels, ['Venue', 'Location', 'Where']);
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
    assert.equal(flyer.untouchedMentions.length, 1);
    assert.equal(
      flyer.untouchedMentions[0].note,
      'Line 3 mentions Studio A in prose — intentionally left unchanged.'
    );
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

    const sixSourcesRes = await fetch(`${baseUrl}/api/check`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        currentVenue: 'Studio A',
        proposedVenue: 'Studio B',
        sources: [
          { name: 'Flyer', text: 'Venue: Studio A' },
          { name: 'Reminder email', text: 'Venue: Studio B' },
          { name: 'Registration page', text: 'Same room as last week.' },
          { name: 'Calendar invite', text: 'Venue: Studio A' },
          { name: 'WhatsApp group', text: 'Venue: Studio B' },
          { name: 'Social post', text: 'Venue: Studio A' },
        ],
      }),
    });
    assert.equal(sixSourcesRes.status, 200);
    const sixData = await sixSourcesRes.json();
    assert.deepEqual(sixData.summary, {
      total: 6,
      needsUpdate: 3,
      alreadyAligned: 2,
      needsReview: 1,
    });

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
          { name: 'Five', text: 'Venue: Studio B' },
          { name: 'Six', text: 'Venue: Studio A' },
          { name: 'Seven', text: 'Venue: Studio A' },
        ],
      }),
    });
    assert.equal(tooManyRes.status, 400);
    assert.match((await tooManyRes.json()).error, /between 1 and 6/i);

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

test('POST /api/check checks .ics calendar invites and validates channel type and channel links', async () => {
  const { baseUrl, close } = await startTestServer();
  try {
    const icsText = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'BEGIN:VEVENT',
      'SUMMARY:Workshop',
      'LOCATION:Studio A',
      "DESCRIPTION:Last year's workshop in Studio A filled up early.",
      'END:VEVENT',
      'END:VCALENDAR',
    ].join('\r\n');

    const okRes = await fetch(`${baseUrl}/api/check`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        currentVenue: 'Studio A',
        proposedVenue: 'Studio B',
        sources: [
          {
            name: 'Calendar invite',
            channelType: 'calendar',
            channelUrl: 'https://calendar.google.com/',
            fileName: 'workshop.ics',
            text: icsText,
          },
        ],
      }),
    });

    assert.equal(okRes.status, 200);
    const data = await okRes.json();
    assert.equal(data.results[0].format, 'ics');
    assert.equal(data.results[0].status, 'needs-update');
    assert.equal(data.results[0].channelType, 'calendar');
    assert.equal(data.results[0].channelUrl, 'https://calendar.google.com/');
    assert.equal(data.results[0].fileName, 'workshop.ics');
    assert.match(data.results[0].correctedAnnouncement, /LOCATION:Studio B\r\nDESCRIPTION:Last year's workshop in Studio A/);

    const badUrlRes = await fetch(`${baseUrl}/api/check`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        currentVenue: 'Studio A',
        proposedVenue: 'Studio B',
        sources: [
          {
            name: 'Flyer',
            channelUrl: 'javascript:alert(1)',
            text: 'Venue: Studio A',
          },
        ],
      }),
    });
    assert.equal(badUrlRes.status, 400);
    assert.match((await badUrlRes.json()).error, /http:\/\/, https:\/\/, or mailto:/i);

    const badTypeRes = await fetch(`${baseUrl}/api/check`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        currentVenue: 'Studio A',
        proposedVenue: 'Studio B',
        sources: [
          {
            name: 'Flyer',
            channelType: 'fax',
            text: 'Venue: Studio A',
          },
        ],
      }),
    });
    assert.equal(badTypeRes.status, 400);
    assert.match((await badTypeRes.json()).error, /channel type/i);
  } finally {
    await close();
  }
});

test('POST /api/check supports cancel mode with optional proposedVenue and .ics STATUS:CANCELLED', async () => {
  const { baseUrl, close } = await startTestServer();
  try {
    const icsText = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'BEGIN:VEVENT',
      'SUMMARY:Workshop',
      'STATUS:CONFIRMED',
      'LOCATION:Studio A',
      "DESCRIPTION:Last year's workshop in Studio A filled up early.",
      'END:VEVENT',
      'END:VCALENDAR',
    ].join('\r\n');

    // Blank proposedVenue in cancel mode defaults to "Cancelled"
    const cancelRes = await fetch(`${baseUrl}/api/check`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mode: 'cancel',
        markIcsCancelled: true,
        currentVenue: 'Studio A',
        proposedVenue: '',
        sources: [
          { name: 'Flyer', text: 'Venue: Studio A\nDetails.' },
          { name: 'Invite', text: icsText },
        ],
      }),
    });

    assert.equal(cancelRes.status, 200);
    const cancelData = await cancelRes.json();
    assert.equal(cancelData.mode, 'cancel');
    assert.equal(cancelData.markIcsCancelled, true);
    assert.equal(cancelData.proposedVenue, 'Cancelled');
    assert.equal(cancelData.results[0].correctedAnnouncement, 'Venue: Cancelled\nDetails.');
    assert.match(cancelData.results[1].correctedAnnouncement, /STATUS:CANCELLED\r\nLOCATION:Cancelled/);
    assert.match(cancelData.results[1].correctedAnnouncement, /DESCRIPTION:Last year's workshop in Studio A/);

    // Moved online keeps .ics active when markIcsCancelled is false
    const onlineRes = await fetch(`${baseUrl}/api/check`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mode: 'cancel',
        markIcsCancelled: false,
        currentVenue: 'Studio A',
        proposedVenue: 'Online (Zoom)',
        sources: [{ name: 'Invite', text: icsText }],
      }),
    });

    assert.equal(onlineRes.status, 200);
    const onlineData = await onlineRes.json();
    assert.equal(onlineData.proposedVenue, 'Online (Zoom)');
    assert.match(onlineData.results[0].correctedAnnouncement, /STATUS:CONFIRMED\r\nLOCATION:Online \(Zoom\)/);

    const badModeRes = await fetch(`${baseUrl}/api/check`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mode: 'archive',
        currentVenue: 'Studio A',
        proposedVenue: 'Studio B',
        sources: [{ name: 'Flyer', text: 'Venue: Studio A' }],
      }),
    });
    assert.equal(badModeRes.status, 400);
    assert.match((await badModeRes.json()).error, /mode/i);
  } finally {
    await close();
  }
});

test('GET /mcp/tools and POST /mcp/tools/rehearse_venue_change expose deterministic agent proofsheet hook', async () => {
  const { baseUrl, close } = await startTestServer();
  try {
    const manifestRes = await fetch(`${baseUrl}/mcp/tools`);
    assert.equal(manifestRes.status, 200);
    const manifest = await manifestRes.json();
    assert.equal(manifest.server.name, 'notice-relay');
    assert.equal(manifest.tools[0].name, 'rehearse_venue_change');
    assert.equal(manifest.tools[0].annotations.readOnlyHint, true);

    const execRes = await fetch(`${baseUrl}/mcp/tools/rehearse_venue_change`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        arguments: {
          currentVenue: 'Studio A',
          proposedVenue: 'Studio B',
          sources: [
            { name: 'Conflicting flyer', text: 'Venue: Studio A\nLocation: Studio B' },
            { name: 'Email', text: 'Where: Studio A' },
          ],
        },
      }),
    });

    assert.equal(execRes.status, 200);
    const body = await execRes.json();
    assert.equal(body.tool, 'rehearse_venue_change');
    assert.equal(body.humanReviewRequired, true);
    assert.equal(body.proofsheet.results[0].status, 'needs-review');
    assert.equal(body.proofsheet.results[1].status, 'needs-update');
    assert.equal(body.proofsheet.results[1].correctedAnnouncement, 'Where: Studio B');

    const unknownToolRes = await fetch(`${baseUrl}/mcp/tools/nonexistent_tool`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(unknownToolRes.status, 404);
  } finally {
    await close();
  }
});
