import test from 'node:test';
import assert from 'node:assert/strict';
import { section } from '../src/solver.js';
import { parseAdsb } from '../server/providers.js';
test('symmetry, finite trailing edge and zero lift at zero incidence', () => {
  const m = section(0);
  assert.equal(m.cl, 0);
  m.upper.forEach((p, i) => assert.ok(Math.abs(p.cp - m.lower[i].cp) < 1e-8));
  assert.equal(m.field(0, 0), null);
  assert.ok(Math.abs(m.field(100, 10).vx - 1) < 0.0001);
});
test('pressure integrated along contour agrees with Kutta-Joukowski lift', () => {
  for (const angle of [-5, 2, 8]) {
    const m = section(angle);
    const loop = m.upper.concat([...m.lower].reverse());
    let lift = 0;
    for (let i = 1; i < loop.length; i++) {
      const a = loop[i - 1],
        b = loop[i];
      lift -= ((a.cp + b.cp) / 2) * (b.x - a.x);
    }
    assert.ok(Math.abs(lift - m.cl) < 0.002, String(lift) + ' vs ' + m.cl);
  }
});
test('ADS-B timestamp, altitude and knots convert to SI', () => {
  const f = parseAdsb(
    {
      hex: 'ab1234',
      flight: 'ABC123 ',
      lat: 10,
      lon: -100,
      seen_pos: 3,
      alt_baro: 35000,
      gs: 450,
      baro_rate: 1000,
    },
    1700000000000,
    1700000002000,
  );
  assert.equal(f.ageSec, 5);
  assert.equal(f.altM, 10668);
  assert.ok(Math.abs(f.groundMps - 231.5) < 0.01);
});

import { flight } from '../server/providers.js';
test('lookup converts passenger numbers, preserves aircraft identity and rejects ambiguity', async (t) => {
  const report = {
    hex: 'aa0033',
    flight: 'JBU1124 ',
    lat: 42,
    lon: -80,
    seen_pos: 3,
    alt_baro: 35000,
    gs: 420,
  };
  let rows = [report],
    requested;
  t.mock.method(globalThis, 'fetch', async (url) => {
    requested = String(url);
    return Response.json({ ac: rows, now: Date.now() });
  });
  const f = await flight('B6 1124');
  assert.ok(requested.endsWith('/callsign/JBU1124'));
  assert.equal(f.callsign, 'JBU1124');
  assert.equal(f.icao24, 'aa0033');
  rows = ['ab1234', 'cd1234'].map((hex) => ({ ...report, flight: 'DAL999', hex }));
  await assert.rejects(flight('DL0999'), { status: 409 });
});
test('stale primary observations cannot be passed off as live', async (t) => {
  const report = { hex: 'aa0044', flight: 'UAL998 ', lat: 45, lon: 15, seen_pos: 300, alt_baro: 31000 };
  t.mock.method(globalThis, 'fetch', async (url) =>
    Response.json(
      String(url).includes('opensky-network') ? { states: [] } : { ac: [report], now: Date.now() },
    ),
  );
  await assert.rejects(flight('UA998'), /stale/);
});
