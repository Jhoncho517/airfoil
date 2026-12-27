import { interpolateAtmosphere, clamp, wrapLon } from '../src/physics.js';
const cache = new Map();
let oauth;
let runtimeEnv = {};
export function configureRuntime(env) {
  runtimeEnv = env || {};
}
const timeout = 15000;
function memo(key, ttl, fn) {
  const old = cache.get(key);
  if (old && Date.now() - old.at < ttl) return old.data;
  const data = Promise.resolve()
    .then(fn)
    .catch((e) => {
      if (cache.get(key)?.data === data) cache.delete(key);
      throw e;
    });
  cache.set(key, { at: Date.now(), data });
  if (cache.size > 180) cache.delete(cache.keys().next().value);
  return data;
}
export async function json(url, opts = {}) {
  const r = await fetch(url, { ...opts, signal: AbortSignal.timeout(timeout) });
  if (!r.ok)
    throw Object.assign(new Error('Upstream returned HTTP ' + r.status), {
      status: r.status === 429 ? 429 : 502,
    });
  return r.json();
}
async function skyHeaders() {
  const id = runtimeEnv.OPENSKY_CLIENT_ID,
    secret = runtimeEnv.OPENSKY_CLIENT_SECRET;
  if (!id || !secret) return {};
  if (!oauth || oauth.exp < Date.now()) {
    const j = await json(
      'https://auth.opensky-network.org/auth/realms/opensky-network/protocol/openid-connect/token',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          grant_type: 'client_credentials',
          client_id: id,
          client_secret: secret,
        }),
      },
    );
    oauth = { token: j.access_token, exp: Date.now() + Math.max(0, j.expires_in - 30) * 1000 };
  }
  return { Authorization: 'Bearer ' + oauth.token };
}
export const IATA = {
  AA: 'AAL',
  DL: 'DAL',
  UA: 'UAL',
  BA: 'BAW',
  AF: 'AFR',
  LH: 'DLH',
  EK: 'UAE',
  QR: 'QTR',
  ET: 'ETH',
  TK: 'THY',
  WN: 'SWA',
  B6: 'JBU',
  AC: 'ACA',
  KL: 'KLM',
  LX: 'SWR',
  SQ: 'SIA',
  QF: 'QFA',
  AS: 'ASA',
  VS: 'VIR',
  KQ: 'KQA',
  TC: 'ATC',
  NH: 'ANA',
  JL: 'JAL',
};
export const normalize = (q) => q.trim().toUpperCase().replace(/\s/g, '');
export function callsign(q) {
  const m = normalize(q).match(/^([A-Z0-9]{2})(\d{1,4}[A-Z]?)$/);
  return m && IATA[m[1]] ? IATA[m[1]] + m[2] : normalize(q);
}
export function parseState(s, now = Date.now()) {
  if (!Array.isArray(s) || !Number.isFinite(s[5]) || !Number.isFinite(s[6])) return null;
  const alt = Number.isFinite(s[13]) ? s[13] : s[7];
  if (!Number.isFinite(alt)) return null;
  return {
    icao24: s[0],
    callsign: s[1]?.trim() || s[0],
    lon: s[5],
    lat: s[6],
    altM: alt,
    altitudeKind: Number.isFinite(s[13]) ? 'Geometric' : 'Barometric',
    groundMps: s[9],
    track: s[10],
    verticalMps: s[11],
    onGround: s[8],
    source: 'OpenSky',
    observedAt: Number.isFinite(s[3]) ? new Date(s[3] * 1000).toISOString() : null,
    ageSec: Number.isFinite(s[3]) ? Math.max(0, Math.round(now / 1000 - s[3])) : null,
    phase: s[8]
      ? 'Ground'
      : !Number.isFinite(s[11])
        ? 'Airborne'
        : s[11] > 2
          ? 'Climb'
          : s[11] < -2
            ? 'Descent'
            : 'Cruise',
  };
}
const fail = (status, message) => Object.assign(new Error(message), { status });
const finite = Number.isFinite;
export function parseAdsb(row, stamp, now = Date.now()) {
  const t = stamp < 1e12 ? stamp * 1000 : stamp;
  if (!row || !finite(t) || !finite(row.seen_pos) || !/^([0-9a-f]{6})$/i.test(row.hex)) return null;
  const m = (n) => (finite(n) ? n * 0.3048 : null);
  const f = parseState(
    [
      row.hex.toLowerCase(),
      row.flight,
      null,
      t / 1000 - row.seen_pos,
      null,
      row.lon,
      row.lat,
      row.alt_baro === 'ground' ? 0 : m(row.alt_baro),
      row.alt_baro === 'ground',
      finite(row.gs) ? row.gs * 0.514444 : null,
      row.track,
      finite(row.baro_rate) ? row.baro_rate * 0.00508 : null,
      null,
      m(row.alt_geom),
    ],
    now,
  );
  return f ? { ...f, type: row.t || null, registration: row.r || null, source: 'adsb.lol' } : null;
}
const fresh = (f) =>
  f && f.observedAt && f.ageSec <= 120 && Date.parse(f.observedAt) <= Date.now() + 30000;
// Honor provider cooldowns across requests served by this instance.
const cooldown = new Map();
let nextFiRequest = 0;
const short = async (url, ms = 4500, opts = {}) => {
  const host = new URL(url).hostname;
  const now = Date.now();
  if ((cooldown.get(host) || 0) > now) throw fail(429, host + ' rate limited');
  if (host === 'opendata.adsb.fi') {
    if (nextFiRequest > now) throw fail(503, 'Backup busy');
    nextFiRequest = now + 1050;
  }
  const r = await fetch(url, { ...opts, signal: AbortSignal.timeout(ms) }).catch((e) => {
    throw fail(503, host + ' ' + e.name);
  });
  if (r.status === 429) {
    const wait = r.headers.get('retry-after') || r.headers.get('x-rate-limit-retry-after-seconds');
    const until = wait && /^\d+$/.test(wait) ? now + Number(wait) * 1000 : Date.parse(wait);
    cooldown.set(host, Number.isFinite(until) && until > now ? until : now + 90000);
    throw fail(429, host + ' rate limited');
  }
  if (!r.ok) throw fail(502, host + ' ' + r.status);
  return r.json();
};
async function directory(path) {
  return memo(
    'dir:' + path,
    3600000,
    async () => (await short('https://api.adsbdb.com/v0/' + path, 2800)).response,
  ).catch(() => null);
}
export function validateFeedKey(value) {
  if (typeof value !== 'string' || !/^sk-lol-[A-Za-z0-9_.~-]{8,300}$/.test(value))
    throw fail(400, 'Enter an adsb.lol key starting with sk-lol-.');
  return value;
}
async function adsb(path, fi = false, key = '') {
  const region = path.startsWith('lat/');
  const source = fi ? 'adsb.fi' : 'adsb.lol';
  const base = fi
    ? 'https://opendata.adsb.fi/api/' + (region ? 'v3/' : 'v2/')
    : 'https://api.adsb.lol/v2/';
  const query = fi ? path.replace(/^reg\//, 'registration/') : path;
  // A browser-supplied key stays local to this request. Never put it in
  // a URL, a cache, a log, or another provider's request.
  let d;
  if (key && !fi) {
    const r = await fetch(base + query, {
      headers: { 'x-api-key': validateFeedKey(key) },
      redirect: 'error',
      signal: AbortSignal.timeout(15000),
    });
    if (r.status === 401 || r.status === 403)
      throw fail(401, 'adsb.lol rejected the key. Check its value or expiry.');
    if (r.status === 429)
      throw fail(429, 'Your personal feed is at its limit. Check your adsb.lol allowance.');
    if (!r.ok) throw fail(503, 'Personal feed unavailable.');
    d = await r.json();
  } else d = await memo(source + ':' + query, region ? 45000 : 14000, () => short(base + query, 13000));
  return (d.ac || [])
    .map((row) => parseAdsb(row, d.now))
    .filter(Boolean)
    .map((f) => ({ ...f, source }));
}
async function sky(hex, box) {
  const p = new URLSearchParams();
  if (hex) p.set('icao24', hex);
  else if (box) {
    const [s, w, n, e] = box;
    p.set('lamin', s);
    p.set('lomin', w);
    p.set('lamax', n);
    p.set('lomax', e);
  }
  const d = await memo('sky:' + p, hex ? 15000 : 55000, async () =>
    short('https://opensky-network.org/api/states/all' + (p.size ? '?' + p : ''), 24000, {
      headers: await skyHeaders(),
    }),
  );
  return (d.states || []).map((s) => parseState(s)).filter(Boolean);
}
const match = (f) =>
  f && !f.onGround && f.altM > 2400 && f.groundMps > 90 && /^[A-Z]{3}\d{1,4}[A-Z]?$/.test(f.callsign);
export function selectLiveAircraft(states, now = Date.now()) {
  return (
    (states || [])
      .map((s) => parseState(s, now))
      .filter(
        (f) =>
          match(f) &&
          f.ageSec !== null &&
          f.ageSec <= 90 &&
          Object.values(IATA).includes(f.callsign.slice(0, 3)),
      )
      .sort((a, b) => a.ageSec - b.ageSec)[0] || null
  );
}
const areas = {
  America: [40.7, -74],
  Europe: [50.5, 5],
  Africa: [-2, 37],
  Asia: [22.4, 114],
  Pacific: [-33, 151],
  Gulf: [25, 55],
  Brazil: [-23, -46],
};
// Give the preferred provider a head start. A slow request must not use
// up the whole browser deadline before independent feeds get a chance.
async function firstReports(sources, accept) {
  const errors = [],
    reports = [];
  return new Promise((resolve) => {
    let next = 0,
      pending = 0,
      done = false,
      timer;
    function start() {
      clearTimeout(timer);
      if (done) return;
      if (next === sources.length) {
        if (!pending) resolve({ reports, errors });
        return;
      }
      const get = sources[next++];
      pending++;
      if (next < sources.length) timer = setTimeout(start, 2400);
      Promise.resolve()
        .then(get)
        .then((rows) => {
          if (done) return;
          const valid = rows.filter(accept);
          if (valid.some(fresh)) {
            done = true;
            clearTimeout(timer);
            resolve({ reports: valid, errors });
          } else reports.push(...valid);
        })
        .catch((e) => {
          if (!done) errors.push(e);
        })
        .finally(() => {
          pending--;
          start();
        });
    }
    start();
  });
}
function outage(errors) {
  const limited = errors.length > 0 && errors.every((e) => e.status === 429);
  const error = fail(
    limited ? 429 : 503,
    limited
      ? 'Position feeds are rate limited. Please retry later.'
      : 'Live feeds are temporarily unavailable. Try another region or flight.',
  );
  error.feeds = errors.map((e) =>
    /^(api.adsb.lol|opendata.adsb.fi|opensky-network.org) /.test(e.message) ? e.message : 'Unavailable',
  );
  return error;
}
export async function discover(region = 'World', key = runtimeEnv.ADSB_LOL_API_KEY) {
  if (region !== 'World' && !Object.hasOwn(areas, region)) throw fail(400, 'Invalid region');
  // Only promise worldwide coverage when the worldwide feed actually responded.
  const global = region === 'World';
  const [lat, lon] = areas[region] || areas.America;
  const path = 'lat/' + lat + '/lon/' + lon + '/dist/220';
  const regional = [() => adsb(path, true), () => adsb(path)];
  const sources = key
    ? [() => adsb(path, false, key)]
    : global
      ? [() => sky(), ...regional]
      : [...regional, () => sky(null, [lat - 3, lon - 4, lat + 3, lon + 4])];
  const { reports, errors } = await firstReports(sources, match);
  const rows = reports.filter(fresh);
  if (!rows.length) {
    if (key && errors[0]?.status) throw errors[0];
    if (errors.length === sources.length) throw outage(errors);
    throw fail(503, 'No recent aircraft reports. Try another region or search a callsign.');
  }
  const backup = global && rows[0].source !== 'OpenSky';
  // Retain a geographically distributed sample instead of returning the entire feed.
  const selected = [],
    bins = new Map();
  for (const f of rows.sort((a, b) => a.ageSec - b.ageSec)) {
    const k = Math.floor(f.lat / 4) + ',' + Math.floor(f.lon / 4);
    const b = bins.get(k) || [];
    b.push(f);
    bins.set(k, b);
  }
  for (let i = 0; i < rows.length && selected.length < 950; i++) {
    let added = false;
    for (const b of bins.values())
      if (b[i]) {
        selected.push(b[i]);
        added = true;
        if (selected.length === 950) break;
      }
    if (!added) break;
  }
  return {
    flights: selected,
    count: rows.length,
    region: backup ? 'America' : region,
    requestedRegion: region,
    source: rows[0].source,
  };
}
export async function liveSample() {
  return (await discover()).flights[0];
}
export async function flight(input, kind = 'auto', key = runtimeEnv.ADSB_LOL_API_KEY) {
  const q = normalize(input).replace(/^([A-Z0-9]{2})-(?=\d+$)/, '$1');
  if (!/^[A-Z0-9-]{2,12}$/.test(q))
    throw fail(400, 'Enter an airline and number, operating callsign, registration or ICAO24.');
  const code = q.match(/^([A-Z0-9]{2})(\d{1,4}[A-Z]?)$/);
  const hex =
    /^[0-9A-F]{6}$/.test(q) &&
    (kind === 'hex' ||
      !code ||
      !/[A-Z]/.test(code[1]) ||
      (!IATA[code[1]] && !/^[A-Z]{2}$/.test(code[1])))
      ? q.toLowerCase()
      : null;
  const reg = !hex && (/-/.test(q) || /^N\d/.test(q) || kind === 'reg');
  let cs = q;
  if (code && !hex && !reg) {
    let prefix = IATA[code[1]];
    if (!prefix) {
      const candidates = await directory('airline/' + code[1]);
      const codes = Array.isArray(candidates)
        ? candidates.filter((c) => c.iata === code[1] && c.icao)
        : [];
      if (codes.length > 1)
        throw fail(409, 'Multiple airlines share this code. Use the operating ICAO callsign.');
      prefix = codes[0]?.icao;
    }
    if (prefix) cs = prefix + code[2].replace(/^0+(?=\d)/, '');
  }
  const filter = (f) =>
    hex
      ? f.icao24 === hex
      : reg
        ? f.registration?.replaceAll('-', '') === q.replaceAll('-', '')
        : f.callsign === cs;
  const path = hex ? 'hex/' + hex : reg ? 'reg/' + q : 'callsign/' + cs;
  const sources = key
    ? [() => adsb(path, false, key)]
    : [
        () => adsb(path),
        () => adsb(path, true),
        async () => {
          if (!reg) return sky(hex);
          const id = (await directory('aircraft/' + q))?.aircraft?.mode_s?.toLowerCase();
          if (!id) return [];
          return (await sky(id)).filter((f) => f.icao24 === id).map((f) => ({ ...f, registration: q }));
        },
      ];
  const { reports, errors } = await firstReports(sources, filter);
  const good = reports.filter(fresh).sort((a, b) => a.ageSec - b.ageSec);
  if (new Set(good.map((f) => f.icao24)).size > 1)
    throw fail(409, 'Multiple matches. Search with the aircraft ICAO24 address.');
  if (!good.length) {
    if (reports.length) throw fail(404, 'Only stale positions found. Try again later.');
    if (key && errors[0]?.status) throw errors[0];
    if (errors.length === sources.length) throw outage(errors);
    throw fail(
      404,
      'No recent position for ' +
        q +
        '. Check that it is airborne and try the operating callsign or registration.',
    );
  }
  return good[0];
}
export async function aircraftInfo(id) {
  if (!/^[a-f0-9]{6}$/i.test(id)) throw fail(400, 'Invalid aircraft ID');
  const a = (await directory('aircraft/' + id))?.aircraft;
  return {
    type: a?.icao_type || null,
    aircraft: a?.type || null,
    registration: a?.registration || null,
  };
}
const LEVELS = [1000, 925, 850, 700, 600, 500, 400, 350, 300, 250, 200, 150, 100];
export function forecastFromResponse(data, altM, at = Date.now()) {
  const h = data.hourly,
    times = h?.time || [];
  if (!times.length) throw new Error('Missing hourly forecast');
  const i = times.reduce(
    (best, t, j) =>
      Math.abs(Date.parse(t + 'Z') - at) < Math.abs(Date.parse(times[best] + 'Z') - at) ? j : best,
    0,
  );
  const rows = LEVELS.map((p) => ({
    pressureHpa: p,
    heightM: h['geopotential_height_' + p + 'hPa']?.[i],
    tempC: h['temperature_' + p + 'hPa']?.[i],
    windMps: h['wind_speed_' + p + 'hPa']?.[i],
    windDir: h['wind_direction_' + p + 'hPa']?.[i],
  }));
  const levels = rows.filter(
    (l) =>
      [l.heightM, l.tempC, l.windMps, l.windDir].every(Number.isFinite) &&
      l.heightM >= (data.elevation ?? -500) - 100,
  );
  const sample = interpolateAtmosphere(levels, altM);
  return {
    sample: sample ? { ...sample, source: 'Open-Meteo forecast', validAt: times[i] + 'Z' } : null,
    levels,
    validAt: times[i] + 'Z',
    fetchedAt: new Date().toISOString(),
    source: 'Open-Meteo forecast',
    gridLat: data.latitude,
    gridLon: data.longitude,
  };
}
function meteoUrl(path, params) {
  const key = runtimeEnv.OPEN_METEO_API_KEY;
  if (key) params.set('apikey', key);
  return 'https://' + (key ? 'customer-' : '') + 'api.open-meteo.com/v1/' + path + '?' + params;
}
export async function weather(lat, lon, altM, at = Date.now()) {
  const hourly = LEVELS.flatMap((p) =>
    ['temperature', 'wind_speed', 'wind_direction', 'geopotential_height'].map(
      (v) => v + '_' + p + 'hPa',
    ),
  ).join(',');
  const params = new URLSearchParams({
    latitude: lat.toFixed(2),
    longitude: lon.toFixed(2),
    hourly,
    forecast_days: '2',
    past_days: '1',
    timezone: 'GMT',
    wind_speed_unit: 'ms',
    cell_selection: 'nearest',
  });
  const data = await memo('weather:' + params, 300000, () => json(meteoUrl('forecast', params)));
  return forecastFromResponse(data, altM, at);
}
export function terrainCoordinates(lat, lon, n = 9, spanKm = 100) {
  const half = spanKm / 2,
    coords = [];
  const dlat = half / 111.195,
    dlon = half / (111.195 * Math.max(0.1, Math.cos((lat * Math.PI) / 180)));
  for (let row = 0; row < n; row++)
    for (let col = 0; col < n; col++)
      coords.push({
        lat: clamp(lat + dlat * (1 - (2 * row) / (n - 1)), -89.99, 89.99),
        lon: wrapLon(lon + dlon * ((2 * col) / (n - 1) - 1)),
      });
  return coords;
}
export async function terrain(lat, lon) {
  // Center grid on rounded location for reusable cached samples; report actual center.
  lat = Math.round(lat * 100) / 100;
  lon = Math.round(lon * 100) / 100;
  const n = 9,
    spanKm = 100,
    coords = terrainCoordinates(lat, lon, n, spanKm),
    params = new URLSearchParams({
      latitude: coords.map((p) => p.lat.toFixed(5)).join(','),
      longitude: coords.map((p) => p.lon.toFixed(5)).join(','),
    });
  const data = await memo('terrain:' + params, 3600000, () => json(meteoUrl('elevation', params)));
  if (
    !Array.isArray(data.elevation) ||
    data.elevation.length !== n * n ||
    !data.elevation.every(Number.isFinite)
  )
    throw new Error('Incomplete terrain elevation response');
  return {
    lat,
    lon,
    n,
    spanKm,
    elevations: data.elevation,
    source: 'Copernicus DEM GLO-90 via Open-Meteo',
    fetchedAt: new Date().toISOString(),
  };
}
