import test from 'node:test';
import assert from 'node:assert/strict';
import { discover } from '../server/providers.js';
const aircraft = {
  hex: 'a12345',
  flight: 'AAL123 ',
  lat: 40.9,
  lon: -73.9,
  seen_pos: 2,
  alt_baro: 35000,
  gs: 415,
};
const blocked = () => new Response(null, { status: 429, headers: { 'Retry-After': '90' } });
const fresh = () => Response.json({ ac: [aircraft], now: Date.now() });
test('worldwide quota fallback is labeled, cached and rate-limited', async (t) => {
  let calls = [];
  t.mock.method(globalThis, 'fetch', async (url) => {
    calls.push(url);
    return url.includes('opendata.adsb.fi/api/v3/lat/40.7/lon/-74/dist/') ? fresh() : blocked();
  });
  for (let i = 0; i < 2; i++) {
    const d = await discover('World');
    assert.equal(d.source, 'adsb.fi');
    assert.equal(d.region, 'America');
    assert.equal(d.requestedRegion, 'World');
    assert.equal(d.flights[0].callsign, 'AAL123');
  }
  assert.equal(calls.length, 2);
});
