import test from 'node:test';
import assert from 'node:assert/strict';
import checkHandler from '../api/check.mjs';
import healthHandler from '../api/health.mjs';
import mcpToolsHandler from '../api/mcp-tools.mjs';

test('Vercel api/health.mjs returns 200 ok on GET and 405 on POST', async () => {
  const getRes = await healthHandler.fetch(new Request('https://notice-relay.vercel.app/api/health'));
  assert.equal(getRes.status, 200);
  assert.deepEqual(await getRes.json(), { ok: true });

  const postRes = await healthHandler.fetch(
    new Request('https://notice-relay.vercel.app/api/health', { method: 'POST' })
  );
  assert.equal(postRes.status, 405);
});

test('Vercel api/check.mjs evaluates venue changes and rejects bad requests cleanly', async () => {
  const okRes = await checkHandler.fetch(
    new Request('https://notice-relay.vercel.app/api/check', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        currentVenue: 'Studio A',
        proposedVenue: 'Studio B',
        sources: [
          { name: 'Flyer', text: 'Venue: Studio A\nLast year in Studio A.' },
          { name: 'Email', text: 'Location: Studio B' },
        ],
      }),
    })
  );

  assert.equal(okRes.status, 200);
  const data = await okRes.json();
  assert.deepEqual(data.summary, {
    total: 2,
    needsUpdate: 1,
    alreadyAligned: 1,
    needsReview: 0,
  });
  assert.equal(data.results[0].correctedAnnouncement, 'Venue: Studio B\nLast year in Studio A.');
  assert.equal(data.results[0].untouchedMentions.length, 1);

  const methodRes = await checkHandler.fetch(
    new Request('https://notice-relay.vercel.app/api/check', { method: 'GET' })
  );
  assert.equal(methodRes.status, 405);

  const badJsonRes = await checkHandler.fetch(
    new Request('https://notice-relay.vercel.app/api/check', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{invalid',
    })
  );
  assert.equal(badJsonRes.status, 400);
});

test('Vercel api/mcp-tools.mjs serves tool manifest on GET and executes rehearse_venue_change on POST', async () => {
  const manifestRes = await mcpToolsHandler.fetch(
    new Request('https://notice-relay.vercel.app/api/mcp-tools')
  );
  assert.equal(manifestRes.status, 200);
  const manifest = await manifestRes.json();
  assert.equal(manifest.tools[0].name, 'rehearse_venue_change');
  assert.equal(manifest.tools[0].annotations.readOnlyHint, true);

  const runRes = await mcpToolsHandler.fetch(
    new Request('https://notice-relay.vercel.app/api/mcp-tools?tool=rehearse_venue_change', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        arguments: {
          currentVenue: 'Studio A',
          proposedVenue: 'Studio B',
          sources: [{ name: 'Flyer', text: 'Where: Studio A' }],
        },
      }),
    })
  );
  assert.equal(runRes.status, 200);
  const body = await runRes.json();
  assert.equal(body.tool, 'rehearse_venue_change');
  assert.equal(body.humanReviewRequired, true);
  assert.equal(body.proofsheet.results[0].correctedAnnouncement, 'Where: Studio B');
});
