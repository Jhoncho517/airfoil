import { spawn } from 'node:child_process';
const api = spawn(process.execPath, ['server/index.js'], { stdio: 'inherit', env: process.env });
const web = spawn(
  process.execPath,
  ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', ...process.argv.slice(2)],
  { stdio: 'inherit', env: process.env },
);
function stop() {
  api.kill();
  web.kill();
}
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
for (const child of [api, web])
  child.on('exit', () => {
    stop();
    process.exit();
  });
