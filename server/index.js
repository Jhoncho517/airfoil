import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import {
  flight,
  weather,
  terrain,
  liveSample,
  discover,
  aircraftInfo,
  configureRuntime,
  validateFeedKey,
} from './providers.js';
configureRuntime(process.env);
const port = Number(process.env.PORT || 8787),
  root = resolve('dist');
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
};
const reply = (res, status, data) => {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
};
const number = (p, key, min, max) => {
  const x = p.get(key);
  const n = Number(x);
  if (x === null || x === '' || !Number.isFinite(n) || n < min || n > max)
    throw Object.assign(new Error('Invalid ' + key), { status: 400 });
  return n;
};
const recent = new Map();
createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');

  try {
    const u = new URL(req.url, 'http://localhost'),
      p = u.searchParams;
    const personal = req.method === 'POST' && ['/api/traffic', '/api/flight'].includes(u.pathname);
    if (!personal && req.method !== 'GET') return reply(res, 405, { error: 'GET only' });
    if (u.pathname.startsWith('/api/')) {
      const key = req.socket.remoteAddress,
        now = Date.now(),
        bucket = recent.get(key) || { at: now, n: 0 };
      if (now - bucket.at > 60000) {
        bucket.at = now;
        bucket.n = 0;
      }
      bucket.n++;
      recent.set(key, bucket);
      if (recent.size > 1000) recent.delete(recent.keys().next().value);
      if (bucket.n > 45) return reply(res, 429, { error: 'Local rate limit; wait a minute.' });
      let feedKey;
      if (personal) {
        if (
          req.headers['content-type'] !== 'text/plain' ||
          !(Number(req.headers['content-length']) > 0 && Number(req.headers['content-length']) <= 320)
        )
          return reply(res, 400, { error: 'Invalid feed key request.' });
        let body = '';
        for await (const chunk of req) body += chunk;
        feedKey = validateFeedKey(body);
      }
      if (u.pathname === '/api/health')
        return reply(res, 200, { ok: true, openskyAuth: !!process.env.OPENSKY_CLIENT_ID });
      if (u.pathname === '/api/traffic')
        return reply(res, 200, await discover(p.get('region') || 'World', feedKey));
      if (u.pathname === '/api/aircraft') return reply(res, 200, await aircraftInfo(p.get('id') || ''));
      if (u.pathname === '/api/live-sample') return reply(res, 200, await liveSample());
      if (u.pathname === '/api/flight')
        return reply(res, 200, await flight(p.get('q') || '', p.get('kind'), feedKey));
      if (u.pathname === '/api/weather' || u.pathname === '/api/terrain') {
        const lat = number(p, 'lat', -90, 90),
          lon = number(p, 'lon', -180, 180);
        if (u.pathname === '/api/terrain') return reply(res, 200, await terrain(lat, lon));
        return reply(res, 200, await weather(lat, lon, number(p, 'alt', -500, 20000)));
      }
      return reply(res, 404, { error: 'Unknown endpoint' });
    }
    let file = resolve(root, '.' + decodeURIComponent(u.pathname));
    if (file !== root && !file.startsWith(root + sep)) return reply(res, 403, { error: 'Forbidden' });
    if (file === root || !(await stat(file).catch(() => null))?.isFile())
      file = resolve(root, 'index.html');
    const content = await readFile(file);
    res.writeHead(200, { 'Content-Type': types[extname(file)] || 'application/octet-stream' });
    res.end(content);
  } catch (e) {
    reply(res, e.status || 502, {
      error: e.status
        ? e.message
        : 'Provider unavailable or build not found. Check connection, provider quota, and npm run build.',
    });
  }
}).listen(port, '127.0.0.1', () => console.log('AEROVISION API http://127.0.0.1:' + port));
