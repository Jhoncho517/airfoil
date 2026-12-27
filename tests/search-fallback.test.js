import test from 'node:test';
import assert from 'node:assert/strict';
import { flight } from '../server/providers.js';
test('a rate-limited callsign lookup can use independent live observations', async (t) => {
  const urls = [];
  t.mock.method(globalThis, 'fetch', async (url) => {
    urls.push(url);
    if (url.includes('api.adsb.lol')) return new Response(null, { status: 429 });
    const ac = [
      { hex: '040197', flight: 'ETH734 ', lat: 43.5, lon: 12, seen_pos: 1, alt_geom: 40225, gs: 441 },
    ];
    return Response.json({ ac, now: Date.now() });
  });
  const f = await flight('ET734');
  assert.equal(f.source, 'adsb.fi');
  assert.equal(f.icao24, '040197');
  assert.deepEqual(urls, [
    'https://api.adsb.lol/v2/callsign/ETH734',
    'https://opendata.adsb.fi/api/v2/callsign/ETH734',
  ]);
});
test('personal feed stays request-scoped and rejects redirects', async (t) => {
  const token = 'sk-lol-placeholder-local-test';
  let calls = 0;
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    calls++;
    assert.equal(url, 'https://api.adsb.lol/v2/callsign/ETH734');
    assert.equal(options.headers['x-api-key'], token);
    assert.equal(options.redirect, 'error');
    return Response.json({
      ac: [
        { hex: '040197', flight: 'ETH734 ', lat: 43, lon: 12, seen_pos: 1, alt_geom: 40225, gs: 440 },
      ],
      now: Date.now(),
    });
  });
  const f = await flight('ET734', 'auto', token);
  assert.equal(f.source, 'adsb.lol');
  assert.ok(!JSON.stringify(f).includes(token));
  await assert.rejects(flight('ET734', 'auto', 'bad-key'), { status: 400 });
  assert.equal(calls, 1);
});
