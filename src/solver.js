// Symmetric Joukowski section. All velocities normalized by free-stream speed.
// p = z + epsilon is centered on the generating circle. w = z + 1/z.
export function section(angle = 4, epsilon = 0.1) {
  const a = (angle * Math.PI) / 180,
    c = Math.cos(a),
    s = Math.sin(a),
    r = 1 + epsilon;
  const le = -1 - 2 * epsilon - 1 / (1 + 2 * epsilon),
    chord = 2 - le;
  const center = (le + 2) / 2;
  function surface(theta) {
    const x = r * Math.cos(theta) - epsilon,
      y = r * Math.sin(theta),
      d = x * x + y * y;
    const X = x + x / d,
      Y = y - y / d;
    // |dW/dp| / |dw/dz| on the circle, with analytic trailing-edge limit.
    const jac = Math.hypot(1 - (x * x - y * y) / (d * d), (2 * x * y) / (d * d));
    const speed = jac < 1e-7 ? c / r : Math.abs(2 * (Math.sin(theta - a) + s)) / jac;
    return {
      u: (X - le) / chord,
      x: ((X - center) * c + Y * s) / chord,
      y: (Y * c - (X - center) * s) / chord,
      cp: 1 - speed * speed,
    };
  }
  function field(x, y) {
    const X = (x * c - y * s) * chord + center,
      Y = (y * c + x * s) * chord;
    const re = X * X - Y * Y - 4,
      im = 2 * X * Y,
      n = Math.hypot(re, im);
    const A = Math.sqrt(Math.max(0, (n + re) / 2)),
      B = (im < 0 ? -1 : 1) * Math.sqrt(Math.max(0, (n - re) / 2));
    let u = (X + A) / 2,
      v = (Y + B) / 2;
    if ((u + epsilon) ** 2 + v * v < r * r) {
      u = (X - A) / 2;
      v = (Y - B) / 2;
    }
    const h = u + epsilon,
      d = h * h + v * v;
    if (d < r * r - 1e-9) return null;
    const invR = h / d,
      invI = -v / d;
    const R = invR * invR - invI * invI,
      I = 2 * invR * invI;
    const U = c - r * r * (c * R - s * I) - 2 * r * s * invI,
      V = -s - r * r * (s * R + c * I) + 2 * r * s * invR;
    const l = (u * u + v * v) ** 2,
      J = 1 - (u * u - v * v) / l,
      K = (2 * u * v) / l,
      D = J * J + K * K;
    if (D < 1e-12) return { vx: c / r, vy: 0, cp: 1 - (c / r) ** 2 };
    const vx = (U * J + V * K) / D,
      vy = (U * K - V * J) / D;
    return { vx: vx * c + vy * s, vy: vy * c - vx * s, cp: 1 - vx * vx - vy * vy };
  }
  const upper = [],
    lower = [];
  for (let i = 0; i <= 180; i++) {
    const t = Math.PI * (1 - i / 180);
    upper.push(surface(t));
    lower.push(surface(-t));
  }
  return { field, upper, lower, cl: (8 * Math.PI * r * s) / chord };
}
