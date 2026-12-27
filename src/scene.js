import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { feature, mesh } from 'topojson-client';
import { geoEquirectangular, geoPath } from 'd3-geo';
import atlas from 'world-atlas/countries-110m.json';
import { AIRCRAFT } from './demo.js';
import { clamp, greatCircle, DEG, windVector } from './physics.js';

const C = { cyan: 0x58dfec, white: 0xe7f1fa, blue: 0x1c445e, grid: 0x214158 };
const v = (x, y, z) => new THREE.Vector3(x, y, z);
function material(color = C.white, extra = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.45, metalness: 0.2, ...extra });
}
function line(points, color = C.cyan, opacity = 1) {
  return new THREE.Line(
    new THREE.BufferGeometry().setFromPoints(points),
    new THREE.LineBasicMaterial({ color, transparent: opacity < 1, opacity }),
  );
}
function globePoint(lat, lon, r = 3) {
  return v(
    r * Math.cos(lat * DEG) * Math.cos(lon * DEG),
    r * Math.sin(lat * DEG),
    -r * Math.cos(lat * DEG) * Math.sin(lon * DEG),
  );
}
function texture() {
  const c = document.createElement('canvas');
  c.width = 2048;
  c.height = 1024;
  const ctx = c.getContext('2d'),
    p = geoEquirectangular()
      .scale(c.width / (2 * Math.PI))
      .translate([c.width / 2, c.height / 2]),
    path = geoPath(p, ctx);
  ctx.fillStyle = '#102d45';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.fillStyle = '#3e645c';
  ctx.beginPath();
  path(feature(atlas, atlas.objects.land));
  ctx.fill();
  ctx.strokeStyle = '#7b9d92';
  ctx.lineWidth = 0.85;
  ctx.beginPath();
  path(mesh(atlas, atlas.objects.countries));
  ctx.stroke();
  ctx.strokeStyle = '#52778a';
  ctx.globalAlpha = 0.42;
  ctx.lineWidth = 1;
  for (let x = 0; x < c.width; x += c.width / 12) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, c.height);
    ctx.stroke();
  }
  for (let y = 0; y < c.height; y += c.height / 6) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(c.width, y);
    ctx.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function dispose(obj) {
  const seen = new Set();
  obj.traverse((o) => {
    if (o.geometry && !seen.has(o.geometry)) {
      o.geometry.dispose();
      seen.add(o.geometry);
    }
    for (const m of Array.isArray(o.material) ? o.material : [o.material])
      if (m && !seen.has(m)) {
        m.map?.dispose();
        m.dispose();
        seen.add(m);
      }
  });
}
function loft(stations, segs = 36) {
  // Stations are [longitudinal x, vertical center, lateral center, vertical radius, lateral radius].
  const pos = [],
    idx = [];
  for (const [x, y, z, ry, rz] of stations)
    for (let j = 0; j < segs; j++) {
      const a = (j / segs) * Math.PI * 2;
      pos.push(x, y + ry * Math.cos(a), z + rz * Math.sin(a));
    }
  for (let i = 0; i < stations.length - 1; i++)
    for (let j = 0; j < segs; j++) {
      const a = i * segs + j,
        b = i * segs + ((j + 1) % segs),
        c = (i + 1) * segs + j,
        d = (i + 1) * segs + ((j + 1) % segs);
      idx.push(a, b, c, b, d, c);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
function wingGeometry(span, rootChord, tipChord, rootX, tipX, y, tipY, side = 1, vertical = false) {
  // Symmetric NACA 00xx thickness geometry; not the manufacturer's true airfoil.
  const pos = [],
    idx = [],
    S = 14,
    CN = 36;
  for (let j = 0; j <= S; j++) {
    const t = j / S,
      ch = rootChord + (tipChord - rootChord) * t,
      lead = rootX + (tipX - rootX) * t,
      dihedral = y + (tipY - y) * t;
    for (let k = 0; k < CN; k++) {
      const theta = (k / CN) * 2 * Math.PI,
        c = (1 - Math.cos(theta)) / 2;
      const h =
        5 *
        0.12 *
        ch *
        (0.2969 * Math.sqrt(c) - 0.126 * c - 0.3516 * c * c + 0.2843 * c ** 3 - 0.1036 * c ** 4) *
        (k <= CN / 2 ? 1 : -1);
      const x = lead - c * ch,
        lateral = side * span * t;
      pos.push(x, vertical ? lateral : dihedral + h, vertical ? dihedral + h : lateral);
    }
  }
  for (let j = 0; j < S; j++)
    for (let k = 0; k < CN; k++) {
      const a = j * CN + k,
        b = j * CN + ((k + 1) % CN),
        c = (j + 1) * CN + k,
        d = (j + 1) * CN + ((k + 1) % CN);
      idx.push(a, c, b, b, c, d);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
function pressureGeometry(g, kind) {
  const p = g.attributes.position,
    n = g.attributes.normal,
    colors = [];
  const low = new THREE.Color('#2468dd'),
    mid = new THREE.Color('#52d8d7'),
    high = new THREE.Color('#f0a449');
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      normalY = n.getY(i);
    let t =
      kind === 'wing'
        ? clamp(0.5 - normalY * 0.35 + 0.12 * Math.exp(-((x - 1) ** 2) * 2), 0, 1)
        : clamp(0.3 + 0.58 * Math.max(0, n.getX(i)), 0, 1);
    const col = t < 0.5 ? low.clone().lerp(mid, t * 2) : mid.clone().lerp(high, (t - 0.5) * 2);
    colors.push(col.r, col.g, col.b);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  return g;
}
function planeModel(type, pressure) {
  const a = AIRCRAFT[type] || AIRCRAFT.GENERIC,
    length = 10,
    span = (a.span / a.length) * length,
    rad = ((a.diameter / a.length) * length) / 2;
  const group = new THREE.Group();
  const shell = material(C.white, { side: THREE.DoubleSide });
  const metallic = material(0x9eb4c4, { side: THREE.DoubleSide });
  const pm = material(0xffffff, { vertexColors: true, side: THREE.DoubleSide, metalness: 0.08 });
  function add(g, kind = 'body', m = shell) {
    const obj = new THREE.Mesh(pressure ? pressureGeometry(g, kind) : g, pressure ? pm : m);
    group.add(obj);
    return obj;
  }
  const stations = [
    [-5, 0, 0, 0.03, 0.03],
    [-4.55, 0.08, 0, rad * 0.26, rad * 0.32],
    [-3.7, 0, 0, rad * 0.85, rad * 0.81],
    [-2.7, 0, 0, rad, rad],
    [2.8, 0, 0, rad, rad],
    [3.65, 0, 0, rad * 0.93, rad * 0.95],
    [4.25, -0.03, 0, rad * 0.72, rad * 0.72],
    [4.75, -0.06, 0, rad * 0.39, rad * 0.4],
    [5, -0.07, 0, 0.015, 0.015],
  ];
  add(loft(stations));
  for (const s of [-1, 1]) {
    const root = 1.55,
      tip = root - (span / 2) * Math.tan(a.sweep * DEG);
    add(wingGeometry(span / 2, 2.65, 0.65, root, tip, -rad * 0.5, rad * 0.1, s), 'wing', metallic);
    add(wingGeometry(span * 0.22, 1.12, 0.36, -3.05, -4.05, 0.02, 0.22, s), 'wing');
    // Rounded wingtip fairing (generic, not exact aircraft geometry).
    const winglet = new THREE.Mesh(
      new THREE.SphereGeometry(0.12, 12, 8),
      pressure ? material(0x36a9e7) : metallic,
    );
    winglet.scale.set(1.9, 1, 1);
    winglet.position.set(tip - 0.2, rad * 0.12, (s * span) / 2);
    group.add(winglet);
    const ez = s * span * 0.22,
      er = rad * 0.76,
      ey = -rad * 1.13;
    add(
      loft([
        [-0.35, ey, ez, er * 0.62, er * 0.63],
        [0.15, ey, ez, er, er],
        [1.05, ey, ez, er, er],
        [1.45, ey, ez, er * 0.86, er * 0.86],
      ]),
      'body',
      metallic,
    );
    const intake = new THREE.Mesh(new THREE.CircleGeometry(er * 0.74, 28), material(0x0c1b2b));
    intake.rotation.y = Math.PI / 2;
    intake.position.set(1.456, ey, ez);
    group.add(intake);
    const hub = new THREE.Mesh(new THREE.SphereGeometry(er * 0.22, 12, 8), material(0x748a9a));
    hub.position.set(1.48, ey, ez);
    group.add(hub);
    if (!pressure) {
      for (let i = 0; i < 25; i++) {
        const w = new THREE.Mesh(
          new THREE.SphereGeometry(0.045, 8, 6),
          material(0x233c56, { metalness: 0.1 }),
        );
        w.scale.set(1, 0.95, 0.3);
        w.position.set(-2.65 + i * 0.255, 0.11, s * rad * 0.99);
        group.add(w);
      }
    }
  }
  add(wingGeometry(span * 0.19, 1.75, 0.38, -3, -4.55, 0, 0, 1, true), 'wing');
  if (!pressure) {
    for (const s of [-1, 1]) {
      const wind = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.17, 0.025), material(0x20354a));
      wind.position.set(4.08, 0.03, s * rad * 0.66);
      wind.rotation.y = s * 0.4;
      group.add(wind);
    }
  }
  return { group, span, rad };
}
function flowField(scene, span, rad, air) {
  // Kinematic illustrative streamlines in body axes; no conservation-law CFD solver.
  const group = new THREE.Group(),
    curves = [],
    cross = clamp(air?.relativeAngle || 0, -25, 25) * DEG,
    deformed = (x, y, z) => {
      const body = Math.exp((-x * x) / 9) * Math.exp((-z * z) / (rad * rad * 4));
      const wing =
        Math.exp(-((x - 0.2 + Math.abs(z) * 0.36) ** 2) / 2) *
        Math.exp(-((Math.abs(z) / (span * 0.48)) ** 6));
      const up = y >= 0 ? 1 : -1;
      const wake = Math.max(0, -x - 2.1),
        tip = Math.exp(-((Math.abs(z) - span * 0.5) ** 2) / 0.35);
      return v(
        x,
        y +
          up * (rad * 0.9 * body + 0.27 * wing) +
          Math.sin(wake * 2.7) * tip * Math.min(0.55, wake * 0.23),
        z + (6 - x) * Math.tan(cross) * 0.32 + Math.cos(wake * 2.7) * tip * Math.min(0.4, wake * 0.18),
      );
    };
  for (let iz = -5; iz <= 5; iz++)
    for (let iy of [-1.1, -0.55, 0.7, 1.25]) {
      const z = (iz * span) / 10;
      const points = Array.from({ length: 101 }, (_, i) => deformed(8 - i * 0.16, iy, z));
      const curve = new THREE.CatmullRomCurve3(points);
      curves.push(curve);
      group.add(line(points, iy > 0 ? 0x4faeee : 0x66f6c9, 0.3));
    }
  const count = curves.length * 5,
    pos = new Float32Array(count * 3),
    g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const particles = new THREE.Points(
    g,
    new THREE.PointsMaterial({
      color: 0x94faff,
      size: 0.065,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    }),
  );
  group.add(particles);
  scene.add(group);
  let clock = 0;
  return (dt) => {
    clock = (clock + dt * clamp((air?.trueMps || 230) / 230, 0.2, 1.8) * 0.2) % 1;
    for (let i = 0; i < count; i++) {
      const p = curves[Math.floor(i / 5)].getPointAt(
        (clock + (i % 5) / 5 + Math.floor(i / 5) * 0.043) % 1,
      );
      pos.set([p.x, p.y, p.z], i * 3);
    }
    g.attributes.position.needsUpdate = true;
  };
}
function terrainColor(h, min, max) {
  return new THREE.Color('#2b6570')
    .lerp(new THREE.Color('#60946c'), clamp(((h - min) / (max - min || 1)) * 1.8, 0, 1))
    .lerp(new THREE.Color('#d5d6ca'), clamp(((h - min) / (max - min || 1)) * 2 - 1, 0, 1));
}
export class SceneView {
  constructor(container) {
    this.el = container;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(42, 1, 0.09, 160);
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(this.renderer.domElement);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.075;
    this.controls.minDistance = 2;
    this.controls.maxDistance = 45;
    this.scene.add(new THREE.AmbientLight(0xffffff, 1.45));
    const l = new THREE.DirectionalLight(0xe1f4ff, 2.3);
    l.position.set(5, 9, 7);
    this.scene.add(l);
    const f = new THREE.DirectionalLight(0x73a9de, 1);
    f.position.set(-6, 2, -8);
    this.scene.add(f);
    this.content = new THREE.Group();
    this.scene.add(this.content);
    this.resize = new ResizeObserver(() => this.size());
    this.resize.observe(container);
    this.size();
    this.last = performance.now();
    this.active = true;
    this.renderer.setAnimationLoop((t) => {
      const dt = clamp((t - this.last) / 1000, 0, 0.05);
      this.last = t;
      if (!this.active) return;
      this.animate?.(dt);
      this.controls.update();
      this.renderer.render(this.scene, this.camera);
    });
  }
  size() {
    const w = this.el.clientWidth,
      h = this.el.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }
  clear() {
    dispose(this.content);
    this.content.clear();
    this.animate = null;
  }
  view(mode, state, reset = true) {
    const prev = this.mode;
    this.mode = mode;
    this.active = true;
    this.clear();
    const flight = state.flight,
      air = state.air;
    if (mode === 'earth') this.earth(state, reset || prev !== mode);
    else if (mode === 'terrain') this.terrain(state, reset || prev !== mode);
    else if (mode === 'atmosphere') this.atmosphere(state, reset || prev !== mode);
    else {
      const { group, span, rad } = planeModel(state.model, mode === 'pressure');
      this.content.add(group);
      const grid = new THREE.GridHelper(23, 23, 0x244d68, 0x193348);
      grid.position.y = -2;
      grid.material.transparent = true;
      grid.material.opacity = 0.6;
      this.content.add(grid);
      if (mode === 'flow') this.animate = flowField(this.content, span, rad, air);
      if (reset || prev !== mode) this.pose(v(13, 8, 15), v(0, 0, 0));
    }
  }
  pose(eye, target) {
    this.camera.position.copy(eye);
    this.controls.target.copy(target);
    this.controls.update();
  }
  earth(s, reset) {
    const f = s.flight;
    const earth = new THREE.Mesh(
      new THREE.SphereGeometry(3, 100, 64),
      material(0xffffff, { map: texture(), roughness: 1, metalness: 0 }),
    );
    this.content.add(earth);
    const halo = new THREE.Mesh(
      new THREE.SphereGeometry(3.06, 64, 40),
      new THREE.MeshBasicMaterial({
        color: 0x49a6dc,
        side: THREE.BackSide,
        transparent: true,
        opacity: 0.15,
      }),
    );
    this.content.add(halo);
    const origin = f.origin,
      dest = f.destination;
    if (origin && dest) {
      const path = Array.from({ length: 101 }, (_, i) => {
        const p = greatCircle(origin, dest, i / 100);
        return globePoint(p.lat, p.lon, 3.03 + 0.1 * Math.sin((i * Math.PI) / 100));
      });
      this.content.add(line(path, 0x82e8f2, 0.9));
      for (const p of [origin, dest]) {
        const dot = new THREE.Mesh(
          new THREE.SphereGeometry(0.044, 12, 8),
          new THREE.MeshBasicMaterial({ color: 0xffffff }),
        );
        dot.position.copy(globePoint(p.lat, p.lon, 3.04));
        this.content.add(dot);
      }
    }
    const history = s.history || [];
    if (history.length > 1)
      this.content.add(
        line(
          history.map((p) => globePoint(p.lat, p.lon, 3.045)),
          0xffc174,
          0.95,
        ),
      );
    const base = globePoint(f.lat, f.lon, 3.015),
      pos = globePoint(f.lat, f.lon, 3.11);
    const marker = new THREE.Mesh(
      new THREE.SphereGeometry(0.061, 20, 12),
      new THREE.MeshBasicMaterial({ color: 0x87f4ff }),
    );
    marker.position.copy(pos);
    this.content.add(marker, line([base, pos], C.cyan, 0.9));
    this.animate = () => {
      marker.scale.setScalar(1 + 0.18 * Math.sin(performance.now() / 350));
    };
    if (reset) this.pose(globePoint(f.lat, f.lon, 8.2).add(v(0, 1.8, 0)), v(0, 0, 0));
  }
  terrain(s, reset) {
    const grid = new THREE.GridHelper(10, 10, 0x326479, 0x1f4053);
    this.content.add(grid);
    const t = s.terrain;
    if (t) {
      const n = t.n,
        heights = t.elevations,
        min = Math.min(...heights),
        max = Math.max(...heights),
        p = [],
        colors = [],
        idx = [];
      // 10 scene units across 100 km; vertical scale 8x to reveal relief.
      const factor = (10 / (t.spanKm * 1000)) * 8;
      for (let r = 0; r < n; r++)
        for (let c = 0; c < n; c++) {
          const h = heights[r * n + c],
            col = terrainColor(h, min, max);
          p.push((c / (n - 1) - 0.5) * 10, h * factor, (r / (n - 1) - 0.5) * 10);
          colors.push(col.r, col.g, col.b);
        }
      for (let r = 0; r < n - 1; r++)
        for (let c = 0; c < n - 1; c++) {
          const i = r * n + c;
          idx.push(i, i + n, i + 1, i + 1, i + n, i + n + 1);
        }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
      geo.setIndex(idx);
      geo.computeVertexNormals();
      const m = new THREE.Mesh(
        geo,
        material(0xffffff, { vertexColors: true, roughness: 1, metalness: 0, side: THREE.DoubleSide }),
      );
      this.content.add(m);
      const wire = new THREE.Mesh(
        geo,
        new THREE.MeshBasicMaterial({
          color: 0xaff1df,
          wireframe: true,
          transparent: true,
          opacity: 0.18,
        }),
      );
      this.content.add(wire);
      const f = s.flight,
        dx = (((f.lon - t.lon + 540) % 360) - 180) * 111.195 * Math.cos(t.lat * DEG),
        dz = (t.lat - f.lat) * 111.195;
      const xx = (dx / t.spanKm) * 10,
        zz = (dz / t.spanKm) * 10;
      if (Math.abs(xx) <= 5 && Math.abs(zz) <= 5) {
        const y = Math.max(0, f.altM * factor),
          ground = heights[Math.round(n / 2 - 0.5) * n + Math.round(n / 2 - 0.5)] * factor;
        const dot = new THREE.Mesh(
          new THREE.SphereGeometry(0.12, 16, 8),
          new THREE.MeshBasicMaterial({ color: C.cyan }),
        );
        dot.position.set(xx, y, zz);
        this.content.add(dot, line([v(xx, Math.min(ground, y), zz), v(xx, y, zz)], C.cyan, 0.9));
      }
    }
    if (reset) this.pose(v(14, 14, 17), v(0, 2, 0));
  }
  atmosphere(s, reset) {
    const layers = s.levels?.length ? s.levels : [],
      f = s.flight;
    const scale = 0.00048;
    const colors = [0x53b6da, 0x58dfe4, 0x73d0b4, 0xb8adf0];
    layers
      .filter((l, i) => i % 2 === 0 || Math.abs(l.heightM - f.altM) < 1500)
      .forEach((l, i) => {
        const y = l.heightM * scale,
          grid = new THREE.GridHelper(10, 5, colors[i % 4], colors[i % 4]);
        grid.material.transparent = true;
        grid.material.opacity = 0.2;
        grid.position.y = y;
        this.content.add(grid);
        const w = windVector(l.windMps, l.windDir),
          dir = v(w.east, 0, -w.north).normalize(),
          len = 0.35 + clamp(l.windMps / 20, 0, 3);
        for (let x = -3; x <= 3; x += 3)
          for (let z = -3; z <= 3; z += 3)
            this.content.add(
              new THREE.ArrowHelper(dir, v(x, y + 0.03, z), len, colors[i % 4], 0.24, 0.15),
            );
      });
    const { group } = planeModel(s.model, false);
    group.scale.setScalar(0.24);
    group.rotation.y = Math.PI / 2 - (f.track ?? 0) * DEG;
    group.position.y = f.altM * scale;
    this.content.add(group);
    const grid = new THREE.GridHelper(12, 12, 0x2c5570, 0x1c3548);
    this.content.add(grid);
    if (reset) this.pose(v(14, 12, 17), v(0, 4, 0));
  }
  reset(s) {
    this.view(this.mode, s, true);
  }
}
