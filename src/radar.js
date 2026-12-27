import { geoMercator, geoPath, geoGraticule10, geoCentroid } from 'd3-geo';
import { feature, mesh } from 'topojson-client';
import atlas from 'world-atlas/countries-50m.json';
import { wrapLon, DEG, clamp } from './physics.js';
const countries = feature(atlas, atlas.objects.countries),
  coast = feature(atlas, atlas.objects.land),
  borders = mesh(atlas, atlas.objects.countries, (a, b) => a !== b);
const names = countries.features.map((f) => [f.properties.name, ...geoCentroid(f)]);
const cities =
  'New York,-74,40.71|Chicago,-87.63,41.88|Toronto,-79.38,43.65|Boston,-71.06,42.36|Denver,-104.99,39.74|Atlanta,-84.39,33.75|Dallas,-96.8,32.78|Miami,-80.19,25.76|Los Angeles,-118.24,34.05|Seattle,-122.33,47.6|London,-.13,51.51|Paris,2.35,48.86|Berlin,13.4,52.52|Madrid,-3.7,40.42|Rome,12.5,41.9|Amsterdam,4.9,52.37|Istanbul,28.98,41|Dubai,55.27,25.2|Doha,51.53,25.29|Delhi,77.2,28.61|Mumbai,72.88,19.08|Beijing,116.4,39.9|Shanghai,121.47,31.23|Hong Kong,114.17,22.32|Tokyo,139.69,35.69|Singapore,103.82,1.35|Sydney,151.21,-33.87|São Paulo,-46.63,-23.55|Nairobi,36.82,-1.29|Dar es Salaam,39.28,-6.82|Kigali,30.06,-1.94|Cairo,31.24,30.04|Johannesburg,28.05,-26.2|Addis Ababa,38.76,8.98|Lagos,3.38,6.52|Mexico City,-99.13,19.43|Bangkok,100.5,13.75|Seoul,126.98,37.57|San Francisco,-122.42,37.77|Washington,-77.04,38.91|Montreal,-73.56,45.5|Vancouver,-123.12,49.28|Phoenix,-112.07,33.45|Minneapolis,-93.26,44.98|Houston,-95.37,29.76|Philadelphia,-75.16,39.95|Pittsburgh,-80,40.44|Detroit,-83.05,42.33|Charlotte,-80.84,35.23|Buffalo,-78.88,42.88'
    .split('|')
    .map((x) => x.split(','));
export function canvasSize(el) {
  const w = el.clientWidth,
    h = el.clientHeight,
    ratio = Math.min(devicePixelRatio, 2);
  const width = Math.round(w * ratio),
    height = Math.round(h * ratio);
  if (el.width !== width || el.height !== height) {
    el.width = width;
    el.height = height;
  }
  const g = el.getContext('2d');
  g.setTransform(ratio, 0, 0, ratio, 0, 0);
  g.clearRect(0, 0, w, h);
  return { g, w, h };
}
const plane = new Path2D(
  'M0 -15 Q2 -15 2 -10 L2 -4 L13 4 L13 6 L2 3 L1.5 10 L5 13 L5 14 L0 13 L-5 14 L-5 13 L-1.5 10 L-2 3 L-13 6 L-13 4 L-2 -4 L-2 -10 Q-2 -15 0 -15Z',
);
export function radar(el, pick) {
  let center = [-74, 41],
    zoom = 1,
    hit = [],
    drag,
    follow = true,
    raf,
    latest;
  const projection = geoMercator(),
    background = document.createElement('canvas');
  let baseKey = '';
  function draw(data = latest) {
    latest = data;
    if (!data || el.hidden) return;
    const { traffic, flight: f, history, sim } = data,
      { g, w, h } = canvasSize(el);
    if (!w || !h) return;
    const scale = Math.max(w, 520) * 1.37 * zoom;
    const key = [...center, w, h, zoom, devicePixelRatio].join('/');
    if (baseKey !== key) {
      baseKey = key;
      projection
        .rotate([-center[0], 0])
        .center([0, center[1]])
        .scale(scale)
        .translate([w / 2, h / 2])
        .clipExtent([
          [0, 0],
          [w, h],
        ]);
      background.width = el.width;
      background.height = el.height;
      const b = background.getContext('2d');
      b.scale(el.width / w, el.height / h);
      const path = geoPath(projection, b);
      b.fillStyle = '#091c2e';
      b.fillRect(0, 0, w, h);
      b.beginPath();
      path(coast);
      b.fillStyle = '#1b3548';
      b.fill();
      b.strokeStyle = '#47738b';
      b.lineWidth = 1;
      b.stroke();
      b.beginPath();
      path(borders);
      b.strokeStyle = '#3a5b70';
      b.lineWidth = 0.9;
      b.stroke();
      b.beginPath();
      path(geoGraticule10());
      b.strokeStyle = '#7aa8c223';
      b.lineWidth = 0.8;
      b.stroke();
      const occupied = [];
      b.textAlign = 'center';
      for (const [name, lon, lat] of [...cities, ...names]) {
        const [x, y] = projection([+lon, +lat]);
        if (x < 5 || x > w - 5 || y < 12 || y > h - 10) continue;
        const isCity = typeof lon === 'string';
        const txt = isCity ? name : name.toUpperCase();
        b.font = isCity ? '12px system-ui' : '600 11px system-ui';
        const r = b.measureText(txt).width / 2 + 9;
        if (occupied.some(([a, d, s]) => Math.abs(d - y) < 25 && Math.abs(a - x) < s + r)) continue;
        occupied.push([x, y, r]);
        b.fillStyle = isCity ? '#9db9cc' : '#7395ac';
        if (isCity) {
          b.beginPath();
          b.arc(x, y, 2, 0, Math.PI * 2);
          b.fill();
        }
        b.fillText(txt, x, y + (isCity ? 15 : 0));
      }
    }
    g.drawImage(background, 0, 0, w, h);
    hit = [];
    const point = (a) => projection([a.lon, a.lat]);
    const icon = (a, x, y, size, color) => {
      g.save();
      g.translate(x, y);
      g.rotate((a.track || 0) * DEG);
      g.scale(size, size);
      g.fillStyle = color;
      g.fill(plane);
      g.restore();
    };
    const spots = [];
    for (const a of traffic) {
      if (sim || a.icao24 === f?.icao24 || Date.now() - Date.parse(a.observedAt) > 120000) continue;
      const [x, y] = point(a);
      if (x < 0 || x > w || y < 0 || y > h || spots.some((p) => Math.hypot(p[0] - x, p[1] - y) < 22))
        continue;
      spots.push([x, y]);
      icon(a, x, y, 0.52, '#91b9d2');
      hit.push([x, y, a]);
    }
    if (!f) return;
    const [x, y] = point(f);
    const trail = (pts, style, dashed = false) => {
      g.beginPath();
      pts.forEach((a, i) => {
        const [px, py] = point(a);
        if (!i || Math.abs(px - point(pts[i - 1])[0]) > w * 0.7) g.moveTo(px, py);
        else g.lineTo(px, py);
      });
      g.setLineDash(dashed ? [5, 5] : []);
      g.strokeStyle = style;
      g.lineWidth = 2.4;
      g.stroke();
      g.setLineDash([]);
    };
    if (sim) trail(data.route, '#c6d6f98c', true);
    if (history.length > 1) trail(history, '#54f5d6');
    if (Number.isFinite(f.track) && !f.onGround) {
      const dir = f.track * DEG;
      g.setLineDash([4, 6]);
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + Math.sin(dir) * 93, y - Math.cos(dir) * 93);
      g.strokeStyle = '#79e4d2aa';
      g.lineWidth = 1.6;
      g.stroke();
      g.setLineDash([]);
    }
    g.beginPath();
    g.arc(x, y, 30, 0, Math.PI * 2);
    g.fillStyle = '#4cead422';
    g.fill();
    g.strokeStyle = '#58eed773';
    g.stroke();
    g.shadowBlur = 13;
    g.shadowColor = '#48e6cf';
    icon(f, x, y, 1.36, '#7ffff0');
    g.shadowBlur = 0;
    g.font = 'bold 13px monospace';
    const width = g.measureText(f.callsign).width + 20;
    g.beginPath();
    g.roundRect(x - width / 2, y + 34, width, 25, 6);
    g.fillStyle = '#5ce6d1';
    g.fill();
    g.fillStyle = '#072022';
    g.textAlign = 'center';
    g.fillText(f.callsign, x, y + 51);
  }
  function schedule() {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => draw());
  }
  function resize(k) {
    zoom = clamp(zoom * k, 0.18, 26);
    schedule();
  }
  el.onwheel = (e) => {
    e.preventDefault();
    resize(Math.exp(-e.deltaY * 0.0015));
  };
  el.onpointerdown = (e) => {
    el.setPointerCapture(e.pointerId);
    drag = [e.clientX, e.clientY, projection([center[0], center[1]]), projection.copy?.()];
    drag[3] = geoMercator()
      .rotate(projection.rotate())
      .center(projection.center())
      .scale(projection.scale())
      .translate(projection.translate());
  };
  el.onpointermove = (e) => {
    if (!drag) return;
    const dx = drag[0] - e.clientX,
      dy = drag[1] - e.clientY;
    if (Math.hypot(dx, dy) < 5) return;
    follow = false;
    const a = drag[3].invert([drag[2][0] + dx, drag[2][1] + dy]);
    center = [wrapLon(a[0]), clamp(a[1], -78, 78)];
    schedule();
  };
  el.onpointerup = (e) => {
    if (drag && Math.hypot(drag[0] - e.clientX, drag[1] - e.clientY) < 6) {
      const row = hit.find(([x, y]) => Math.hypot(e.offsetX - x, e.offsetY - y) < 14);
      if (row) pick(row[2]);
    }
    drag = null;
  };
  el.onpointercancel = () => (drag = null);
  return {
    draw(data, reset = false) {
      if (reset) {
        follow = true;
        zoom = 1;
      }
      if (follow && data.flight) center = [data.flight.lon, clamp(data.flight.lat, -78, 78)];
      draw(data);
    },
    zoom: resize,
    center() {
      follow = true;
      if (latest?.flight) center = [latest.flight.lon, latest.flight.lat];
      zoom = 1;
      schedule();
    },
  };
}
