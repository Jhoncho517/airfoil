import './style.css';
import { airData, isa, FT, distanceKm, greatCircle } from './physics.js';
import { AIRCRAFT, demoFlight, demoWeather, ROUTE } from './demo.js';
import { radar, canvasSize } from './radar.js';
import { lab } from './lab.js';
import terrainExample from './data/demo-terrain.json';
const $ = (id) => document.getElementById(id);
const icons = {
  search: 'M21 21l-5-5 M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0',
  clock: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0 M12 6v6l4 2',
  info: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0 M12 11v6 M12 7v.2',
  map: 'M3 5l6-3 6 3 6-3v17l-6 3-6-3-6 3z M9 2v17 M15 5v17',
  earth: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0 M2 12h20 M12 2c-6 6-6 14 0 20 6-6 6-14 0-20',
  plane: 'M3 14l2-2 4 1 5-5-10-4 2-2 12 2 2-2q4-2 2 2l-2 2 2 12-2 2-4-10-5 5 1 4-2 2-2-5z',
  terrain: 'M2 20 9 5l4 7 3-5 6 13z M6 12l3 2 2-3',
  wind: 'M3 8h10a3 3 0 1 0-3-3 M2 12h17a3 3 0 1 0-3-3 M4 16h9a3 3 0 1 1-3 3',
  chart: 'M3 3v18h18 M6 15l4-6 4 3 6-8',
  plus: 'M5 12h14 M12 5v14',
  minus: 'M5 12h14',
  target: 'M20 12a8 8 0 1 1-16 0 8 8 0 0 1 16 0 M12 1v6 M12 17v6 M1 12h6 M17 12h6 M12 12h.1',
  expand: 'M3 9V3h6 M15 3h6v6 M21 15v6h-6 M9 21H3v-6',
  swap: 'M3 7h17l-4-4 M21 17H4l4 4',
  link: 'M9 15l6-6 M13 5l2-2a4 4 0 0 1 6 6l-5 5 M11 19l-2 2a4 4 0 0 1-6-6l5-5',
  pause: 'M8 5v14 M16 5v14',
  play: 'M6 4v16l14-8z',
  refresh: 'M21 4v6h-6 M20 10a8 8 0 1 0-1 7',
  download: 'M12 3v12 M6 9l6 6 6-6 M4 16v5h16v-5',
  close: 'M5 5l14 14 M19 5 5 19',
};
const icon = (k) =>
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' +
  icons[k] +
  '"/></svg>';
document.querySelectorAll('[data-i]').forEach((n) => (n.innerHTML = icon(n.dataset.i)));
const text = (id, s) => ($(id).textContent = s),
  num = (x, d = 0) =>
    Number.isFinite(x)
      ? x.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d })
      : '—';
let feedKey = '',
  failedFlight = null;
const warn = (s) => {
  $('recovery').hidden =
    !s ||
    !/feed|provider|key|quota|timeout|temporarily|network|rate limit|aircraft reports/i.test(s) ||
    s.startsWith('Searching');

  $('notice').hidden = !s;
  text('notice', s);
};
const age = (f) =>
  f?.observedAt ? Math.round((Date.now() - Date.parse(f.observedAt)) / 1000) : Infinity;
const unit = (n, u, d = 0) => num(n, d) + ' <em>' + u + '</em>';
const speed = (f) => (Number.isFinite(f?.groundMps) ? f.groundMps * 3.6 : null);
const S = {
  mode: 'map',
  traffic: [],
  flight: null,
  history: [],
  terrain: null,
  levels: [],
  model: 'GENERIC',
  sim: false,
  paused: false,
  air: null,
  route: Array.from({ length: 101 }, (_, i) => greatCircle(ROUTE.origin, ROUTE.destination, i / 100)),
};
const map = radar($('map'), (f) => choose(f)),
  updateLab = lab();
const models = {
  B738: 'B738',
  B739: 'B738',
  B737: 'B738',
  B38M: 'B738',
  A320: 'A320',
  A20N: 'A320',
  A319: 'A320',
  A321: 'A320',
  A21N: 'A320',
  B788: 'B789',
  B789: 'B789',
  B78X: 'B789',
};
let view,
  seq = 0,
  trafficSeq = 0,
  searching = false,
  polling = false,
  weatherSeq = 0,
  terrainSeq = 0,
  lastWeather = 0,
  lastTraffic = 0,
  lastPoll = 0,
  wxPoint = null,
  weather = null,
  selectedMode = 'flow',
  badGL = false;
const api = async (path, params = {}) => {
  const keyed = feedKey && ['flight', 'traffic'].includes(path);
  const r = await fetch('/api/' + path + '?' + new URLSearchParams(params), {
    ...(keyed
      ? { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: feedKey, redirect: 'error' }
      : {}),
    signal: AbortSignal.timeout(36000),
    cache: 'no-store',
  });
  if (!r.headers.get('content-type')?.includes('json'))
    throw Error('Data service unavailable. Please reload.');
  const data = await r.json();
  if (!r.ok) {
    if (keyed && [401, 429].includes(r.status)) {
      S.paused = true;
      lastTraffic = Date.now();
    }
    throw Error(data.error || 'Feed unavailable');
  }
  return data;
};
function clock() {
  const f = S.flight;
  text('utc', new Date().toISOString().slice(11, 19) + ' UTC');
  const elapsed = age(f),
    fresh = elapsed >= -30 && elapsed < 120;
  text(
    'status',
    S.sim
      ? 'Demo'
      : !f
        ? 'Awaiting feed'
        : S.paused
          ? 'Paused'
          : fresh
            ? 'Live · ' + Math.max(0, elapsed) + 's ago'
            : 'Stale position',
  );
  $('status').className = S.sim || S.paused || !fresh ? 'old' : '';
  text(
    'stamp',
    S.sim
      ? 'Simulated JFK to SFO'
      : f
        ? f.source +
          ' · ' +
          new Date(f.observedAt).toISOString().slice(11, 19) +
          ' UTC' +
          (S.paused ? '' : ' · 20s refresh')
        : 'Waiting for an observation',
  );
}
function render(reset = false, drawLab = true) {
  const f = S.flight;
  clock();
  text('callsign', f?.callsign || 'Select a flight');
  text(
    'details',
    !f
      ? 'Search or choose an aircraft'
      : S.sim
        ? 'JFK to SFO · simulated'
        : [f.registration || f.icao24.toUpperCase(), f.type || f.aircraft, f.phase]
            .filter(Boolean)
            .join(' · '),
  );
  text('position', f ? num(f.lat, 3) + '°  ' + num(f.lon, 3) + '°' : 'No position selected');
  $('metrics').innerHTML = [
    ['Altitude', unit(f ? f.altM * FT : null, 'ft')],
    ['Ground speed', unit(speed(f), 'km/h')],
    ['True track', unit(f?.track, '°')],
    ['Vertical speed', unit(Number.isFinite(f?.verticalMps) ? f.verticalMps * FT * 60 : null, 'ft/min')],
  ]
    .map(([label, value]) => '<div><label>' + label + '</label><strong>' + value + '</strong></div>')
    .join('');
  S.air = f ? airData(f, weather || isa(f.altM)) : null;
  const a = S.air;
  $('conditions').innerHTML = [
    ['Air temp.', unit(a?.tempC, '°C', 1)],
    ['Pressure', unit(a?.pressureHpa, 'hPa')],
    [
      'Wind from',
      a?.windMps != null ? unit(a.windMps * 3.6, 'km/h') + ' <em>' + num(a.windDir) + '°</em>' : '—',
    ],
  ]
    .map(([k, v]) => '<div><label>' + k + '</label><strong>' + v + '</strong></div>')
    .join('');
  text(
    'forecastTime',
    !f
      ? 'No weather loaded'
      : weather?.validAt
        ? 'Open-Meteo forecast · ' + weather.validAt.replace('T', ' ').replace('Z', ' UTC')
        : S.sim
          ? 'Illustrative wind · standard atmosphere'
          : 'ISA estimate · forecast wind unavailable',
  );
  $('pause').innerHTML = icon(S.paused ? 'play' : 'pause');
  $('pause').setAttribute('aria-label', S.paused ? 'Resume updates' : 'Pause updates');
  $('replay').hidden = !S.sim;
  $('airframe').value = S.model;
  $('demo').textContent = S.sim ? 'Return to live' : 'Demo flight';
  for (const k of ['pause', 'forecast', 'copy']) $(k).disabled = !f;
  if (drawLab) updateLab(a);
  draw(reset);
}
function profile() {
  const { g, w, h } = canvasSize($('profile')),
    pts = S.sim ? Array.from({ length: 101 }, (_, i) => demoFlight(i / 100)) : S.history;
  if (!pts.length) return;
  const t0 = Date.parse(pts[0].observedAt),
    dt = Date.parse(pts.at(-1).observedAt) - t0;
  const max = Math.max(1000, ...pts.map((f) => f.altM * FT)),
    min = S.sim ? 0 : Math.max(-2000, Math.min(...pts.map((f) => f.altM * FT)) - 500);
  const X = (i) =>
      55 + (w - 90) * (S.sim ? i / 100 : dt ? (Date.parse(pts[i].observedAt) - t0) / dt : 0.5),
    Y = (v) => h - 76 - ((h - 135) * (v - min)) / (max + 500 - min);
  g.font = '12px monospace';
  g.fillStyle = '#a1b6d1';
  g.textAlign = 'right';
  for (let i = 0; i <= 4; i++) {
    const v = min + ((max + 500 - min) * i) / 4;
    g.fillText(num(v), 49, Y(v) + 4);
    g.strokeStyle = '#284154';
    g.beginPath();
    g.moveTo(55, Y(v));
    g.lineTo(w - 35, Y(v));
    g.stroke();
  }
  g.beginPath();
  g.strokeStyle = '#55e4cf';
  g.lineWidth = 2;
  pts.forEach((f, i) => g.lineTo(X(i), Y(f.altM * FT)));
  g.stroke();
  g.fillStyle = '#55e4cf';
  for (const [i, f] of pts.entries())
    if (!S.sim || i === Math.round(S.flight.progress * 100)) {
      g.beginPath();
      g.arc(X(i), Y(f.altM * FT), 4, 0, 7);
      g.fill();
    }
  g.textAlign = 'left';
  g.fillText(S.sim ? 'JFK' : new Date(t0).toISOString().slice(11, 19), 55, h - 54);
  g.textAlign = 'right';
  g.fillText(S.sim ? 'SFO' : new Date(t0 + dt).toISOString().slice(11, 19), w - 35, h - 54);
}
async function draw(reset = false) {
  const mode = S.mode,
    flat = mode === 'map',
    chart = mode === 'profile',
    aircraft = mode === 'flow';
  $('map').hidden = !flat;
  $('scene').hidden = flat || chart;
  $('profile').hidden = !chart;
  $('maphead').hidden = !flat;
  $('sceneTools').hidden = !aircraft;
  $('maptools').hidden = chart;
  $('plus').hidden = $('minus').hidden = !flat;
  if (view) view.active = false;
  $('scene').style.visibility = 'hidden';
  let msg = '';
  const captions = {
    map: S.sim
      ? 'Simulated route · Natural Earth'
      : S.regionalBackup
        ? 'Northeast US traffic · Search worldwide'
        : 'Natural Earth · dashed line shows track direction',
    profile: S.sim
      ? 'Demo altitude (ft)'
      : 'Altitude (ft) · ' + S.history.length + ' observations · UTC',
    earth: 'Natural Earth · observed trail in amber',
    terrain: 'Copernicus DEM via Open-Meteo · 8× relief',
    flow:
      'Approximate ' +
      AIRCRAFT[S.model].name +
      ' · illustrative ' +
      (selectedMode === 'flow' ? 'flow' : 'pressure'),
    atmosphere: 'Forecast winds · relative arrow lengths',
  };
  text('legend', captions[mode]);
  if (flat) map.draw(S, reset);
  else if (!S.flight) msg = 'Select an active flight first.';
  else if (chart) profile();
  else if (mode === 'terrain' && !S.terrain) msg = 'Elevation grid unavailable or loading.';
  else if (mode === 'atmosphere' && !S.levels.length)
    msg = 'No vertical forecast available. Try Fetch weather.';
  else {
    try {
      if (!view && !badGL) {
        const { SceneView } = await import('./scene.js');
        if (mode !== S.mode) return;
        view ??= new SceneView($('scene'));
      }
      if (badGL) throw Error('no GL');
      view.view(aircraft ? selectedMode : mode, S, reset);
      $('scene').style.visibility = 'visible';
    } catch {
      badGL = true;
      msg = '3D needs WebGL 2. The live map, profile and airfoil still work.';
    }
  }
  $('empty').hidden = !msg;
  text('empty', msg);
}
function setMode(mode) {
  S.mode = mode;
  document.querySelectorAll('[data-mode]').forEach((b) => {
    b.classList.toggle('on', b.dataset.mode === mode);
    b.setAttribute('aria-pressed', b.dataset.mode === mode);
  });
  draw(true);
  if (mode === 'terrain' && S.flight) loadTerrain();
}
async function forecast() {
  const f = S.flight;
  if (!f) return;
  const n = ++weatherSeq;
  lastWeather = Date.now();
  $('forecast').disabled = true;
  text('forecastTime', 'Loading upper-air forecast…');
  try {
    const d = await api('weather', { lat: f.lat, lon: f.lon, alt: f.altM });
    if (n !== weatherSeq) return;
    weather = d.sample;
    wxPoint = f;
    S.levels = d.levels;
    render();
  } catch {
    if (n === weatherSeq)
      text(
        'forecastTime',
        weather?.validAt
          ? 'Previous forecast · ' + weather.validAt
          : 'Forecast unavailable · standard atmosphere',
      );
  } finally {
    if (n === weatherSeq) $('forecast').disabled = false;
  }
}
async function loadTerrain() {
  const f = S.flight;
  if (!f || (S.terrain && distanceKm(f, S.terrain) < 25)) return;
  const n = ++terrainSeq;
  S.terrain = null;
  draw();
  try {
    const d = await api('terrain', { lat: f.lat, lon: f.lon });
    if (n !== terrainSeq) return;
    S.terrain = d;
    draw(true);
  } catch {
    if (n === terrainSeq) warn('Terrain service unavailable. Select another view or retry later.');
  }
}
function clearFlight() {
  searching = false;
  ++weatherSeq;
  ++terrainSeq;
  S.history = [];
  S.levels = [];
  S.terrain = null;
  weather = null;
  wxPoint = null;
  S.model = 'GENERIC';
  S.paused = false;
  S.sim = false;
  polling = false;
}
function update(f, reset) {
  if (!reset && Date.parse(f.observedAt) <= Date.parse(S.flight.observedAt)) return;
  S.flight = f;
  S.history.push(f);
  if (S.history.length > 360) S.history.shift();
  if (reset || (S.model === 'GENERIC' && f.type)) S.model = models[f.type] || 'GENERIC';
  if (wxPoint && (distanceKm(f, wxPoint) > 50 || Math.abs(f.altM - wxPoint.altM) > 450)) {
    weather = null;
    S.levels = [];
    wxPoint = null;
  }
  render(reset);
  if (reset || Date.now() - lastWeather > 120000 || (!weather && Date.now() - lastWeather > 45000))
    forecast();
  if (S.mode === 'terrain') loadTerrain();
}
function choose(f) {
  failedFlight = null;
  const n = ++seq;
  clearFlight();
  warn('');
  if (document.activeElement !== $('query')) $('query').value = '';
  lastPoll = Date.now();
  update(f, true);
  if (!f.type)
    api('aircraft', { id: f.icao24 })
      .then((a) => {
        if (n !== seq || !a.type) return;
        S.flight = { ...S.flight, ...a };
        if (S.model === 'GENERIC') S.model = models[a.type] || 'GENERIC';
        render(false, false);
      })
      .catch(() => {});
}
async function track(q, kind = 'auto') {
  if (!q.trim()) return;
  const n = ++seq;
  searching = true;
  polling = false;
  warn('Searching position feeds for ' + q + '…');
  try {
    const f = await api('flight', { q, kind });
    if (n === seq) {
      choose(f);
      $('query').value = kind === 'hex' ? 'hex:' + q : q;
      setMode('map');
    }
  } catch (e) {
    if (n === seq) {
      failedFlight = [q, kind];
      warn(e.message + (S.flight ? ' Previous selection retained.' : ''));
    }
  } finally {
    if (n === seq) searching = false;
  }
}
async function refresh() {
  if (S.sim || !S.flight) return traffic(true);
  if (polling || searching) return;
  polling = true;
  const n = seq;
  lastPoll = Date.now();
  try {
    const f = await api('flight', { q: S.flight.icao24, kind: 'hex' });
    if (n !== seq) return;
    if (!$('recovery').hidden || $('notice').textContent.startsWith('Last position retained.')) warn('');
    update(
      {
        ...S.flight,
        ...f,
        type: f.type || S.flight.type,
        registration: f.registration || S.flight.registration,
      },
      false,
    );
  } catch (e) {
    if (n === seq) warn('Last position retained. ' + e.message);
  } finally {
    if (n === seq) polling = false;
  }
}
function next() {
  const options = S.traffic.filter((f) => age(f) < 120 && f.icao24 !== S.flight?.icao24);
  if (!options.length) return traffic(true);
  const a = options[Math.floor(Math.random() * options.length)];
  choose(a);
  setMode('map');
}
async function traffic(pick = false) {
  const n = ++trafficSeq,
    start = seq;
  lastTraffic = Date.now();
  const requested = pick ? $('region').value : S.requestedRegion || $('region').value;
  if (!S.traffic.length) text('count', '…');
  try {
    const d = await api('traffic', { region: requested });
    if (n !== trafficSeq) return;
    S.traffic = d.flights;
    S.requestedRegion = requested;
    S.regionalBackup = d.region !== requested;
    $('region').value = d.region;
    $('browse').title =
      d.region !== requested
        ? 'Worldwide feed unavailable. Showing Northeast US traffic. Search works worldwide.'
        : 'Browse recent flights';
    text('count', S.traffic.length);
    if (start === seq && pick && S.traffic.length) {
      const preferred =
        S.traffic.find(
          (f) =>
            f.lon > -80 &&
            f.lon < -71 &&
            f.lat > 38 &&
            f.lat < 44 &&
            /^(JBU|AAL|DAL|UAL)/.test(f.callsign),
        ) || S.traffic[0];
      choose(preferred);
      setMode('map');
    } else if (S.mode === 'map') draw();
  } catch (e) {
    if (n !== trafficSeq) return;
    S.traffic = S.traffic.filter((f) => age(f) < 120);
    text('count', S.traffic.length || 'Retry');
    if (S.mode === 'map') draw();
    // Background map requests must never overwrite a dedicated flight search.
    if (start === seq && pick && !searching && !S.sim) warn(e.message);
  }
}
function demo(p = 0.64) {
  S.flight = demoFlight(p, S.model);
  S.history = S.route.slice(0, Math.floor(100 * p) + 1);
  weather = demoWeather(S.flight.altM);
  S.levels = [];
  $('progress').value = p * 1000;
  if (distanceKm(S.flight, terrainExample) < 24) S.terrain = terrainExample;
  else if (S.terrain && distanceKm(S.flight, S.terrain) > 35) S.terrain = null;
  render(false);
}
function open(title, html) {
  text('dialogTitle', title);
  $('body').innerHTML = html;
  $('drawer').showModal();
}
function retryFeed() {
  if (failedFlight) return track(...failedFlight);
  if (S.flight && !S.sim) return refresh();
  warn('Loading live positions…');
  return traffic(true);
}
$('retryFeed').onclick = retryFeed;
$('feedSetup').onclick = $('keyAction').onclick = () => {
  open(
    'Live data settings',
    `<p>Shared providers can reach their limits. For a personal allowance, <a href="https://www.adsb.lol/mmb" target="_blank" rel="noopener noreferrer">get an adsb.lol key ↗</a>.</p>
 <p>Your browser holds the key in memory until you reload or disconnect. Airfoil sends it through this server to adsb.lol for position requests. Your allowance covers both searches and automatic updates.</p>
 <form id="keyForm"><label for="personalKey">Personal API key</label><input required autocomplete="off" type="password" id="personalKey" placeholder="sk-lol-…" maxlength="307" pattern="sk-lol-.{8,300}"><button type="submit">Use key and retry</button></form>
 ${feedKey ? '<button id="disconnect">Disconnect and use shared feeds</button>' : ''}`,
  );
  function change(key) {
    feedKey = key;
    $('personalKey').value = '';
    $('drawer').close();
    text('feedSetup', key ? 'Personal feed settings' : 'Live data settings');
    text('keyAction', key ? 'Check personal key' : 'Use a personal key');
    ++seq;
    ++trafficSeq;
    searching = polling = false;
    S.paused = false;
    retryFeed();
  }
  $('keyForm').onsubmit = (e) => {
    e.preventDefault();
    change($('personalKey').value.trim());
  };
  if ($('disconnect')) $('disconnect').onclick = () => change('');
};
$('drawer').addEventListener('close', () => {
  if ($('personalKey')) $('personalKey').value = '';
});
function about() {
  open(
    'Sources and limits',
    '<p>Search an active flight by airline and number, operating callsign, registration or ICAO24 address. For ambiguous six-character identifiers use <b>hex:</b> before the address. Codeshares, changed callsigns and gaps in coverage can prevent matches.</p><p><a href="https://openskynetwork.github.io/opensky-api/rest.html">OpenSky</a>, <a href="https://adsb.lol">adsb.lol</a> and <a href="https://adsb.fi/">adsb.fi</a> provide positions. If the worldwide feed is unavailable, the map switches to Northeast US. Search still checks flights worldwide. <a href="https://www.adsbdb.com/">adsbdb</a> supplies airline and aircraft metadata. The worldwide map displays a sample of up to 950 airborne flights, with regional filters. The selected aircraft refreshes every 20 seconds while visible. A blue aircraft is another recent report. Dashed lines show direction, solid trails join session observations.</p><p>Altitude uses geometric height where supplied and otherwise barometric altitude. The aircraft phase is estimated from vertical speed. Wind and pressure use <a href="https://open-meteo.com/">Open-Meteo</a> forecasts interpolated in height. Terrain uses Copernicus DEM GLO-90 via Open-Meteo. The 3D airframes use approximate reference geometry.</p><p>The symmetric Joukowski section solves steady potential flow with the Kutta condition. The angle and shape are adjustable assumptions. Pressure coefficient is dimensionless. The blue-to-red scale clips values outside its endpoints. The speed animation is slowed for visibility. Results omit shocks, viscosity and stall. The 3D flow and colors are illustrative. Unsuitable for operational navigation.</p>',
  );
}
$('browse').onclick = () => {
  if ($('count').textContent === 'Retry') return traffic(!S.flight);
  open(
    'Airborne flights',
    '<input id="filter" aria-label="Filter callsigns" placeholder="Filter callsigns"><div id="list"></div>',
  );
  const fill = () => {
    const list = $('list');
    list.replaceChildren();
    for (const f of S.traffic.filter(
      (f) => age(f) < 120 && f.callsign.includes($('filter').value.toUpperCase().trim()),
    )) {
      const b = document.createElement('button');
      b.textContent = f.callsign + '    ' + num(f.altM * FT) + ' ft    ' + num(speed(f)) + ' km/h';
      b.onclick = () => {
        $('drawer').close();
        choose(f);
      };
      list.append(b);
    }
    if (!list.children.length)
      list.textContent = 'No matches in this sample. Use Track flight for worldwide search.';
  };
  $('filter').oninput = fill;
  fill();
};
$('help').onclick = $('sources').onclick = about;
$('close').onclick = () => $('drawer').close();
$('copy').onclick = async () => {
  const url = location.origin + '/?' + (S.sim ? 'demo=1' : 'hex=' + S.flight.icao24);
  try {
    await navigator.clipboard.writeText(url);
    warn('Tracking link copied. Site access is required.');
    setTimeout(() => {
      if ($('notice').textContent.startsWith('Tracking link copied.')) warn('');
    }, 3200);
  } catch {
    warn(url);
  }
};
$('search').onsubmit = (e) => {
  e.preventDefault();
  const q = $('query').value.trim();
  if (/^hex:/i.test(q)) track(q.slice(4), 'hex');
  else track(q);
};
$('modes').onclick = (e) => {
  const b = e.target.closest('[data-mode]');
  if (b) setMode(b.dataset.mode);
};
$('region').onchange = () => traffic(true);
$('newFlight').onclick = next;
$('plus').onclick = () => map.zoom(1.55);
$('minus').onclick = () => map.zoom(1 / 1.55);
$('center').onclick = () => (S.mode === 'map' ? map.center() : draw(true));
$('expand').onclick = () => document.querySelector('.world').classList.toggle('big');
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') document.querySelector('.world').classList.remove('big');
});
$('airframe').onchange = (e) => {
  S.model = e.target.value;
  draw(true);
};
$('layer').onclick = () => {
  selectedMode = selectedMode === 'flow' ? 'pressure' : 'flow';
  text('layer', selectedMode === 'flow' ? 'Pressure colors' : 'Airflow');
  draw(true);
};
$('demo').onclick = () => {
  if (S.sim) {
    ++seq;
    S.sim = false;
    S.flight = null;
    clearFlight();
    render();
    traffic(true);
    return;
  }
  ++seq;
  clearFlight();
  failedFlight = null;
  S.sim = true;
  S.model = 'B738';
  S.paused = true;
  warn('');
  $('query').value = '';
  demo();
  setMode('map');
};
$('progress').oninput = (e) => {
  S.paused = true;
  demo(+e.target.value / 1000);
};
$('progress').onchange = () => {
  if (S.mode === 'terrain') loadTerrain();
};
$('forecast').onclick = forecast;
$('refresh').onclick = () => (S.sim ? demo() : refresh());
$('pause').onclick = () => {
  S.paused = !S.paused;
  render(false, false);
  if (!S.paused && !S.sim) refresh();
};
new ResizeObserver(() => draw()).observe($('stage'));
setInterval(() => {
  clock();
  if (document.hidden || S.sim) return;
  if (!S.paused && S.flight && Date.now() - lastPoll >= 20000) refresh();
  if (!S.paused && !searching && Date.now() - lastTraffic >= 90000)
    traffic(!S.flight && !$('query').value && !args.has('flight') && !args.has('hex'));
}, 1000);
setInterval(() => {
  if (S.sim && !S.paused) {
    const p = Math.min(1, S.flight.progress + 0.003);
    if (p === 1) S.paused = true;
    demo(p);
  }
}, 500);
const args = new URLSearchParams(location.search);
render(true);
if (args.has('demo')) $('demo').click();
else if (args.has('hex') || args.has('flight')) {
  lastTraffic = Date.now();
  track(args.get('hex') || args.get('flight') || '', args.has('hex') ? 'hex' : 'auto').finally(() => {
    if (!S.sim) traffic();
  });
} else traffic(true);
