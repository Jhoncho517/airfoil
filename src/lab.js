import { section } from './solver.js';
import { clamp } from './physics.js';
import { canvasSize } from './radar.js';
const $ = (id) => document.getElementById(id);
const palette = [
  [35, 53, 141],
  [20, 119, 191],
  [28, 212, 205],
  [240, 220, 87],
  [255, 113, 68],
];
export function lab() {
  const canvas = $('airfoil'),
    bg = document.createElement('canvas');
  let model,
    paths = [],
    speed = 65,
    paused = false,
    flightAir,
    preferFlight = true,
    linked = false,
    clock = 0,
    last = 0,
    dirty = 0;
  function plot() {
    const { g, w, h } = canvasSize($('plot'));
    const L = 40,
      R = w - 12,
      T = 14,
      B = h - 32;
    const min = Math.floor(Math.min(-1, ...model.upper.concat(model.lower).map((p) => p.cp)));
    const X = (u) => L + u * (R - L),
      Y = (q) => T + ((q - min) / (1 - min)) * (B - T);
    g.font = '11px monospace';
    g.fillStyle = '#a2b9d0';
    g.strokeStyle = '#2b3e52';
    g.lineWidth = 1;
    for (let i = 0; i <= 4; i++) {
      let u = i / 4,
        q = min + (1 - min) * u;
      g.beginPath();
      g.moveTo(X(u), T);
      g.lineTo(X(u), B);
      g.moveTo(L, Y(q));
      g.lineTo(R, Y(q));
      g.stroke();
      g.textAlign = 'right';
      g.fillText(q.toFixed(1), L - 6, Y(q) + 4);
      g.textAlign = 'center';
      g.fillText(+u.toFixed(2), X(u), B + 14);
    }
    g.fillText('x / c', (L + R) / 2, h - 1);
    g.fillText('Cp', 12, 10);
    for (const [pts, color] of [
      [model.upper, '#55e4cf'],
      [model.lower, '#ffba71'],
    ]) {
      g.beginPath();
      pts.forEach((p, i) => (i ? g.lineTo(X(p.u), Y(p.cp)) : g.moveTo(X(p.u), Y(p.cp))));
      g.strokeStyle = color;
      g.lineWidth = 2;
      g.stroke();
    }
  }
  function redraw() {
    const { w, h } = canvasSize(canvas);
    if (!w || !h) return;
    const alpha = +$('alpha').value,
      offset = +$('offset').value / 100,
      cp = $('field').value === 'cp';
    model = section(alpha, offset);
    speed = linked && flightAir?.trueMps > 0 ? flightAir.trueMps : +$('speed').value;
    $('alphaValue').value = alpha + '°';
    $('offsetValue').value = offset.toFixed(2);
    $('speedValue').value = speed.toFixed(0) + ' m/s';
    $('speed').disabled = linked;
    $('sync').textContent = linked ? 'Manual speed' : 'Use flight speed';
    $('sync').disabled = !linked && !(flightAir?.trueMps > 0);
    $('sync').title = $('sync').disabled
      ? 'Requires weather-derived airspeed'
      : 'Use horizontal airspeed estimate';
    $('units').textContent = cp ? 'Cp' : 'm/s';
    $('low').textContent = cp ? '−1.5' : '0';
    $('high').textContent = cp ? '+1' : (1.65 * speed).toFixed(0);
    const rho = flightAir?.density || 1.225,
      q = 0.5 * rho * speed ** 2;
    $('coeff').innerHTML =
      '<div><label>Section lift Cₗ</label><strong>' +
      model.cl.toFixed(3) +
      '</strong></div><div><label>Dynamic pressure</label><strong>' +
      (q / 1000).toFixed(2) +
      ' <em>kPa</em></strong></div>';
    $('modelInfo').textContent =
      'Joukowski · ' +
      (linked ? 'flight speed estimate' : 'manual speed') +
      ' · ρ ' +
      rho.toFixed(3) +
      ' kg/m³';
    $('validity').textContent =
      '2D inviscid, incompressible model. ' +
      (speed / Math.sqrt(1.4 * 287.05 * ((flightAir?.tempC ?? 15) + 273.15)) > 0.3
        ? 'High Mach. Use for illustration only.'
        : 'No stall or viscous drag prediction.');
    const S = Math.min(w * 0.52, h * 2.15),
      X = (x) => w / 2 + x * S,
      Y = (y) => h / 2 - y * S;
    bg.width = Math.round(w);
    bg.height = Math.round(h);
    const g = bg.getContext('2d'),
      image = g.createImageData(bg.width, bg.height);
    for (let j = 0; j < bg.height; j++)
      for (let i = 0; i < bg.width; i++) {
        const f = model.field((i - w / 2) / S, (h / 2 - j) / S);
        if (!f) continue;
        const val = clamp(cp ? (f.cp + 1.5) / 2.5 : Math.hypot(f.vx, f.vy) / 1.65, 0, 0.9999) * 4,
          k = Math.floor(val),
          v = val - k;
        const idx = 4 * (j * bg.width + i);
        for (let a = 0; a < 3; a++)
          image.data[idx + a] = (palette[k][a] * (1 - v) + palette[k + 1][a] * v) * 0.77;
        image.data[idx + 3] = 255;
      }
    g.putImageData(image, 0, 0);
    paths = [];
    for (let y0 = (-h / S) * 0.8; y0 <= (h / S) * 0.8; y0 += h / S / 25) {
      let x = -w / 2 / S,
        y = y0;
      const path = [];
      g.beginPath();
      for (let j = 0; j < 620 && x < w / 2 / S; j++) {
        const f = model.field(x, y);
        if (!f) break;
        const dt = 0.006;
        const mid = model.field(x + 0.5 * dt * f.vx, y + 0.5 * dt * f.vy);
        if (!mid) break;
        const a = X(x),
          b = Y(y);
        path.push([a, b]);
        if (!j) g.moveTo(a, b);
        else g.lineTo(a, b);
        x += mid.vx * dt;
        y += mid.vy * dt;
      }
      g.strokeStyle = '#e2ffff73';
      g.lineWidth = 0.8;
      g.stroke();
      if (path.length > 3) paths.push(path);
    }
    g.beginPath();
    for (const p of model.upper.concat([...model.lower].reverse())) g.lineTo(X(p.x), Y(p.y));
    g.closePath();
    g.fillStyle = '#091829';
    g.fill();
    g.strokeStyle = '#e6fbff';
    g.lineWidth = 1.3;
    g.stroke();
    plot();
    paint();
  }
  function paint() {
    const { g, w, h } = canvasSize(canvas);
    g.drawImage(bg, 0, 0, w, h);
    g.strokeStyle = '#f5ffffc0';
    g.lineWidth = 1.25;
    g.beginPath();
    paths.forEach((p, i) => {
      for (let k = (clock + i * 17) % 49; k < p.length - 3; k += 49) {
        const j = Math.floor(k);
        g.moveTo(...p[j]);
        g.lineTo(...p[j + 3]);
      }
    });
    g.stroke();
  }
  function animate(t) {
    if (!paused && t - last > 30 && !document.hidden) {
      clock += Math.min(60, t - last) * Math.min(240, speed) * 0.0013;
      last = t;
      paint();
    }
    requestAnimationFrame(animate);
  }
  function schedule() {
    cancelAnimationFrame(dirty);
    dirty = requestAnimationFrame(redraw);
  }
  for (const id of ['alpha', 'offset', 'field']) $(id).oninput = schedule;
  $('speed').oninput = () => {
    preferFlight = false;
    schedule();
  };
  $('sync').onclick = () => {
    preferFlight = linked = !linked;
    schedule();
  };
  $('freeze').onclick = () => {
    paused = !paused;
    $('freeze').innerHTML = $(paused ? 'playIcon' : 'pauseIcon')?.innerHTML || (paused ? '▶' : 'Ⅱ');
    $('freeze').setAttribute('aria-label', paused ? 'Resume animation' : 'Pause animation');
  };
  $('csv').onclick = () => {
    const content =
      'x_over_c,cp_upper,cp_lower,alpha_deg,epsilon,speed_m_s\n' +
      model.upper
        .map((p, i) =>
          [p.u, p.cp, model.lower[i].cp, $('alpha').value, +$('offset').value / 100, speed].join(','),
        )
        .join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([content], { type: 'text/csv' }));
    a.download = 'airfoil-pressure.csv';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  new ResizeObserver(schedule).observe(canvas);
  redraw();
  requestAnimationFrame(animate);
  return (air) => {
    flightAir = air;
    linked = preferFlight && air?.trueMps > 0;
    schedule();
  };
}
